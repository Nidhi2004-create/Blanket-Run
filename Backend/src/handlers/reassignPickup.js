const { docClient } = require("../config/dynamo");
const { response } = require("../utils/response");
const { canActOnPickup } = require("../utils/normalize");
const { GetCommand, TransactWriteCommand } = require("@aws-sdk/lib-dynamodb");

exports.handler = async (event) => {
  try {
    // 1. Parse request body
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, { error: "Invalid JSON request body" });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return response(400, {
        error: "Request body must be a JSON object",
      });
    }

    const { pickupId, volunteerName, newRequestId, teamName } = body;

    if (
      typeof pickupId !== "string" ||
      !pickupId.trim() ||
      typeof volunteerName !== "string" ||
      !volunteerName.trim() ||
      typeof newRequestId !== "string" ||
      !newRequestId.trim()
    ) {
      return response(400, {
        error: "pickupId, volunteerName and newRequestId are required",
      });
    }

    if (teamName !== undefined && teamName !== null && typeof teamName !== "string") {
      return response(400, {
        error: "teamName must be a string",
      });
    }

    // Read table names
    const pickupsTable = process.env.PICKUPS_TABLE;
    const requestsTable = process.env.REQUESTS_TABLE;

    if (!pickupsTable || !requestsTable) {
      throw new Error("DynamoDB table environment variables are missing");
    }

    //  Get pickup
    const pickupResult = await docClient.send(
      new GetCommand({
        TableName: pickupsTable,
        Key: { pickupId },
        ConsistentRead: true,
      }),
    );

    const pickup = pickupResult.Item;

    if (!pickup) {
      return response(404, { error: "Pickup not found" });
    }

    if (pickup.status !== "claimed") {
      return response(409, {
        error: "Only claimed pickups can be reassigned",
      });
    }

    if (!canActOnPickup(pickup, volunteerName, teamName)) {
      return response(403, {
        error: "Only the volunteer who claimed this pickup can reassign it",
      });
    }

    if (!pickup.requestId) {
      return response(400, {
        error: "Pickup is not linked to a shelter request",
      });
    }

    if (pickup.requestId === newRequestId) {
      return response(400, {
        error: "Pickup is already assigned to this request",
      });
    }

    //  get original , shelter requests
    const [oldResult, newResult] = await Promise.all([
      docClient.send(
        new GetCommand({
          TableName: requestsTable,
          Key: { requestId: pickup.requestId },
          ConsistentRead: true,
        }),
      ),
      docClient.send(
        new GetCommand({
          TableName: requestsTable,
          Key: { requestId: newRequestId },
          ConsistentRead: true,
        }),
      ),
    ]);

    const oldRequest = oldResult.Item;
    const newRequest = newResult.Item;

    if (!oldRequest) {
      return response(404, {
        error: "Original shelter request not found",
      });
    }

    if (!newRequest) {
      return response(404, {
        error: "New shelter request not found",
      });
    }

    if (newRequest.status !== "open") {
      return response(409, {
        error: "New shelter request is not open",
      });
    }

    // validate item type and quantity
    if (pickup.itemType?.toLowerCase() !== newRequest.itemType?.toLowerCase()) {
      return response(400, {
        error: "Pickup item type does not match the new shelter request",
      });
    }

    const pickupQuantity = Number(pickup.quantity);
    const oldClaimed = Number(oldRequest.claimedQuantity ?? 0);
    const newClaimed = Number(newRequest.claimedQuantity ?? 0);
    const oldRequired = Number(oldRequest.quantity);
    const newRequired = Number(newRequest.quantity);

    if (
      !Number.isInteger(pickupQuantity) ||
      pickupQuantity < 1 ||
      !Number.isInteger(oldClaimed) ||
      oldClaimed < 0 ||
      !Number.isInteger(newClaimed) ||
      newClaimed < 0 ||
      !Number.isInteger(newRequired) ||
      newRequired < 1 ||
      !Number.isInteger(oldRequired) ||
      oldRequired < 1
    ) {
      return response(400, {
        error: "Invalid pickup or shelter request quantities",
      });
    }

    if (newClaimed + pickupQuantity > newRequired) {
      return response(409, {
        error:
          "Pickup quantity exceeds the new shelter's remaining requirement",
        remainingQuantity: newRequired - newClaimed,
      });
    }

    // calculate new claimed quantities
    const updatedOldClaimed = Math.max(0, oldClaimed - pickupQuantity);

    const updatedNewClaimed = newClaimed + pickupQuantity;

    const newStatus = updatedNewClaimed >= newRequired ? "fulfilled" : "open";

    const oldStatus =
      oldRequest.status === "cancelled"
        ? "cancelled"
        : updatedOldClaimed >= oldRequired
          ? "fulfilled"
          : "open";

    const updatedAt = new Date().toISOString();

    //  atomically update both requests and pickup
    await docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: requestsTable,
              Key: { requestId: pickup.requestId },
              UpdateExpression:
                "SET claimedQuantity = :claimed, #status = :status, updatedAt = :updatedAt",
              ConditionExpression:
                "#version = :oldVersion AND (attribute_not_exists(claimedQuantity) OR claimedQuantity = :oldClaimed)",
              ExpressionAttributeNames: {
                "#version": "version",
                "#status": "status",
              },
              ExpressionAttributeValues: {
                ":claimed": updatedOldClaimed,
                ":status": oldStatus,
                ":updatedAt": updatedAt,
                ":oldVersion": oldRequest.version,
                ":oldClaimed": oldClaimed,
              },
            },
          },

          {
            Update: {
              TableName: requestsTable,
              Key: { requestId: newRequestId },
              UpdateExpression:
                "SET claimedQuantity = :claimed, #status = :status, updatedAt = :updatedAt",
              ConditionExpression:
                "#status = :open AND #version = :newVersion AND (attribute_not_exists(claimedQuantity) OR claimedQuantity = :newClaimed)",
              ExpressionAttributeNames: {
                "#status": "status",
                "#version": "version",
              },
              ExpressionAttributeValues: {
                ":claimed": updatedNewClaimed,
                ":status": newStatus,
                ":updatedAt": updatedAt,
                ":open": "open",
                ":newVersion": newRequest.version,
                ":newClaimed": newClaimed,
              },
            },
          },
          {
            Update: {
              TableName: pickupsTable,
              Key: { pickupId },
              UpdateExpression:
                "SET requestId = :newRequestId, requestVersion = :newVersion, reassignedAt = :updatedAt",
              ConditionExpression:
                "#status = :claimed AND requestId = :oldRequestId",
              ExpressionAttributeNames: {
                "#status": "status",
              },
              ExpressionAttributeValues: {
                ":claimed": "claimed",
                ":oldRequestId": pickup.requestId,
                ":newRequestId": newRequestId,
                ":newVersion": newRequest.version,
                ":updatedAt": updatedAt,
              },
            },
          },
        ],
      }),
    );

    return response(200, {
      message: "Pickup reassigned successfully",
      pickupId,
      oldRequestId: pickup.requestId,
      newRequestId,
      pickupQuantity,
      oldClaimedQuantity: updatedOldClaimed,
      newClaimedQuantity: updatedNewClaimed,
      newRequestStatus: newStatus,
    });
  } catch (error) {
    console.error("Reassign pickup error:", error);

    if (error.name === "TransactionCanceledException") {
      return response(409, {
        error:
          "Pickup or shelter request changed. Please refresh and try again.",
      });
    }

    return response(500, {
      error: "Internal server error",
    });
  }
};
