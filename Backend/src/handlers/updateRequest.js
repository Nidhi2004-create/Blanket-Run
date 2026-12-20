const { docClient } = require("../config/dynamo");
const {
  UpdateCommand,
  GetCommand,
  ScanCommand,
} = require("@aws-sdk/lib-dynamodb");
const { response } = require("../utils/response");

exports.handler = async (event) => {
  const requestId = event.pathParameters?.id;
  try {
    if (!requestId) {
      return response(400, {
        error: "Request ID is required",
      });
    }

    let body;
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, {
        error: "Invalid JSON in request body",
      });
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return response(400, {
        error: "Request body must be a JSON object",
      });
    }

    const allowedFields = ["quantity", "neededBy", "status"];

    const invalidFields = Object.keys(body).filter(
      (field) => !allowedFields.includes(field),
    );
    if (invalidFields.length > 0) {
      return response(400, {
        error: `Invalid fields: ${invalidFields.join(", ")}`,
      });
    }

    const { quantity, neededBy, status } = body;
    if (
      quantity === undefined &&
      neededBy === undefined &&
      status === undefined
    ) {
      return response(400, {
        error: "At least one field is required to update the request",
      });
    }
    if (
      quantity !== undefined &&
      (typeof quantity !== "number" ||
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        quantity > 500)
    ) {
      return response(400, {
        error: "Quantity must be a positive number between 1 and 500",
      });
    }

    if (
      neededBy !== undefined &&
      (typeof neededBy !== "string" ||
        isNaN(Date.parse(neededBy)) ||
        !/^\d{4}-\d{2}-\d{2}T/.test(neededBy))
    ) {
      return response(400, {
        error: "neededBy must be a valid ISO timestamp",
      });
    }
    if (status !== undefined && status !== "cancelled") {
      return response(400, {
        error: "Status can only be updated to cancelled",
      });
    }
    // Fetch the existing request before updating it
    const existingResult = await docClient.send(
      new GetCommand({
        TableName: process.env.REQUESTS_TABLE,
        Key: { requestId },
        ConsistentRead: true,
      }),
    );

    const existingRequest = existingResult.Item;

    if (!existingRequest) {
      return response(404, {
        error: "Request not found",
      });
    }
    const currentClaimed = Number(existingRequest.claimedQuantity ?? 0);

    if (
      quantity !== undefined &&
      quantity < currentClaimed &&
      status !== "cancelled"
    ) {
      return response(409, {
        error: `Quantity cannot be reduced below the already claimed quantity (${currentClaimed})`,
        claimedQuantity: currentClaimed,
      });
    }

    const updateFields = {};

    if (quantity !== undefined) {
      updateFields.quantity = quantity;

      if (existingRequest.status !== "cancelled") {
        const currentClaimed = Number(existingRequest.claimedQuantity ?? 0);

        updateFields.status = currentClaimed >= quantity ? "fulfilled" : "open";
      }
    }
    if (neededBy !== undefined) {
      updateFields.neededBy = new Date(neededBy).toISOString();
    }
    if (status !== undefined) {
      updateFields.status = status;
    }
    const updateExpressions = [];
    const expressionNames = {};
    const expressionValues = {};
    for (const [key, value] of Object.entries(updateFields)) {
      updateExpressions.push(`#${key} = :${key}`);
      expressionNames[`#${key}`] = key;
      expressionValues[`:${key}`] = value;
    }

    updateExpressions.push("#version = #version + :one");
    updateExpressions.push("#updatedAt = :updatedAt");

    expressionNames["#version"] = "version";
    expressionNames["#updatedAt"] = "updatedAt";

    expressionValues[":one"] = 1;
    expressionValues[":updatedAt"] = new Date().toISOString();

    const updateExpression = `SET ${updateExpressions.join(", ")}`;
    expressionNames["#status"] = "status";
    expressionValues[":cancelled"] = "cancelled";
    expressionValues[":expectedVersion"] = existingRequest.version;
    expressionValues[":currentClaimed"] = currentClaimed;
    const updateParams = {
      TableName: process.env.REQUESTS_TABLE,
      Key: {
        requestId,
      },
      UpdateExpression: updateExpression,
      ExpressionAttributeNames: expressionNames,
      ExpressionAttributeValues: expressionValues,
      ReturnValues: "ALL_NEW",
      ConditionExpression:
        "attribute_exists(requestId) AND #status <> :cancelled AND #version = :expectedVersion AND (attribute_not_exists(claimedQuantity) OR claimedQuantity = :currentClaimed)",
    };

    const result = await docClient.send(new UpdateCommand(updateParams));
    const updatedRequest = result.Attributes;

    // Check whether the request was cancelled
    const needsRedirect = updatedRequest.status === "cancelled";

    let redirectSuggestions = [];
    let affectedPickups = [];

    if (needsRedirect) {
      // Find pickups claimed against this request (paginated)
      let lastEvaluatedKey;
      do {
        const pickupResult = await docClient.send(
          new ScanCommand({
            TableName: process.env.PICKUPS_TABLE,
            FilterExpression: "requestId = :requestId AND #status = :claimed",
            ExpressionAttributeNames: {
              "#status": "status",
            },
            ExpressionAttributeValues: {
              ":requestId": requestId,
              ":claimed": "claimed",
            },
            ...(lastEvaluatedKey && { ExclusiveStartKey: lastEvaluatedKey }),
          }),
        );
        affectedPickups.push(...(pickupResult.Items || []));
        lastEvaluatedKey = pickupResult.LastEvaluatedKey;
      } while (lastEvaluatedKey);

      // Find alternative open requests only if a claimed pickup exists
      if (affectedPickups.length > 0) {
        const suggestionsResult = await docClient.send(
          new ScanCommand({
            TableName: process.env.REQUESTS_TABLE,
            FilterExpression:
              "#status = :open AND itemType = :itemType AND requestId <> :requestId",
            ExpressionAttributeNames: {
              "#status": "status",
            },
            ExpressionAttributeValues: {
              ":open": "open",
              ":itemType": existingRequest.itemType,
              ":requestId": requestId,
            },
          }),
        );

        redirectSuggestions = (suggestionsResult.Items || []).filter(
          (request) => {
            const required = Number(request.quantity);
            const claimed = Number(request.claimedQuantity ?? 0);
            const remaining = required - claimed;

            return (
              Number.isInteger(required) &&
              Number.isInteger(claimed) &&
              remaining > 0 &&
              affectedPickups.some(
                (pickup) => Number(pickup.quantity) <= remaining,
              )
            );
          },
        );

        // Prioritise same-area requests, then other areas
        redirectSuggestions.sort((a, b) => {
          const aSameArea =
            a.area?.toLowerCase() === existingRequest.area?.toLowerCase();

          const bSameArea =
            b.area?.toLowerCase() === existingRequest.area?.toLowerCase();

          if (aSameArea && !bSameArea) return -1;
          if (!aSameArea && bSameArea) return 1;

          return new Date(b.createdAt) - new Date(a.createdAt);
        });
      }
    }

    const hasRedirect = needsRedirect && affectedPickups.length > 0;
    return response(200, {
      request: updatedRequest,
      redirectRequired: hasRedirect,
      needsRedirect: hasRedirect,
      affectedPickups,
      redirectSuggestions,
    });
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") {
      try {
        const existingRequest = await docClient.send(
          new GetCommand({
            TableName: process.env.REQUESTS_TABLE,
            Key: { requestId },
          }),
        );

        if (!existingRequest.Item) {
          return response(404, {
            error: "Request not found",
          });
        }

        if (existingRequest.Item.status === "cancelled") {
          return response(409, {
            error: "This request is already cancelled.",
          });
        }

        return response(409, {
          error: "This request changed while you were editing. Refresh and try again.",
        });
      } catch (readError) {
        console.error("Error checking request:", readError);
      }
    }

    console.error("Error updating request:", error);

    return response(500, {
      error: "Failed to update request",
    });
  }
};
