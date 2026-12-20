const { docClient } = require("../config/dynamo");
const { response } = require("../utils/response");
const { canActOnPickup } = require("../utils/normalize");
const { GetCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");

exports.handler = async (event) => {
  try {
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, {
        error: "Invalid JSON request body",
      });
    }
    // 1. Read and validate request body
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return response(400, {
        error: "Request body must be a JSON object",
      });
    }
    const { pickupId, volunteerName, teamName } = body;

    if (
      typeof pickupId !== "string" ||
      !pickupId.trim() ||
      typeof volunteerName !== "string" ||
      !volunteerName.trim()
    ) {
      return response(400, {
        error: "pickupId and volunteerName are required",
      });
    }

    if (teamName !== undefined && teamName !== null && typeof teamName !== "string") {
      return response(400, {
        error: "teamName must be a string",
      });
    }

    const pickupsTable = process.env.PICKUPS_TABLE;
    const requestsTable = process.env.REQUESTS_TABLE;

    if (!pickupsTable || !requestsTable) {
      throw new Error("DynamoDB table environment variables are missing");
    }

    // 2. Fetch pickup details
    const result = await docClient.send(
      new GetCommand({
        TableName: pickupsTable,
        Key: { pickupId },
        ConsistentRead: true,
      }),
    );

    const pickup = result.Item;

    if (!pickup) {
      return response(404, {
        error: "Pickup not found",
      });
    }

    // 3. Check whether pickup is claimed
    if (pickup.status !== "claimed") {
      return response(409, {
        error: "Pickup is not currently claimed",
      });
    }

    // 4. Verify the volunteer (or teammate) who claimed it
    if (!canActOnPickup(pickup, volunteerName, teamName)) {
      return response(403, {
        error:
          "Only the volunteer who claimed this pickup can mark it as delivered",
      });
    }

    // 4b. Check linked request is not cancelled
    if (pickup.requestId) {
      const reqResult = await docClient.send(
        new GetCommand({
          TableName: requestsTable,
          Key: { requestId: pickup.requestId },
          ConsistentRead: true,
        }),
      );
      if (reqResult.Item && reqResult.Item.status === "cancelled") {
        return response(409, {
          error:
            "The shelter cancelled this request. Redirect this bundle to another shelter before delivering.",
        });
      }
    }

    // 5. Update pickup status conditionally
    const deliveredAt = new Date().toISOString();
    const cleanVolunteer = volunteerName.trim();

    const updated = await docClient.send(
      new UpdateCommand({
        TableName: pickupsTable,
        Key: { pickupId },
        UpdateExpression:
          "SET #status = :delivered, deliveredAt = :deliveredAt, deliveredBy = :deliveredBy",
        ConditionExpression: "#status = :claimed",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":claimed": "claimed",
          ":delivered": "delivered",
          ":deliveredAt": deliveredAt,
          ":deliveredBy": cleanVolunteer,
        },
        ReturnValues: "ALL_NEW",
      }),
    );

    const attrs = updated.Attributes || pickup;

    return response(200, {
      message: "Pickup delivered successfully",
      pickupId,
      volunteerName: cleanVolunteer,
      status: "delivered",
      deliveredAt,
      deliveredBy: attrs.deliveredBy ?? cleanVolunteer,
      claimedBy: attrs.claimedBy,
      teamName: attrs.teamName ?? null,
      requestId: attrs.requestId ?? null,
      itemType: attrs.itemType,
      quantity: attrs.quantity,
    });
  } catch (error) {
    console.error("Deliver pickup error:", error);

    if (error.name === "ConditionalCheckFailedException") {
      return response(409, {
        error: "Pickup status changed. Please refresh and try again.",
      });
    }

    if (error instanceof SyntaxError) {
      return response(400, {
        error: "Invalid JSON request body",
      });
    }

    return response(500, {
      error: "Internal server error",
    });
  }
};
