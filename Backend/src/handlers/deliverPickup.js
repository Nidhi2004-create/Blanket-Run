const { docClient } = require("../config/dynamo");
const { response } = require("../utils/response");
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
    const { pickupId, volunteerName } = body;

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

    const pickupsTable = process.env.PICKUPS_TABLE;

    if (!pickupsTable) {
      throw new Error("PICKUPS_TABLE environment variable is missing");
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

    // 4. Verify the volunteer who claimed it
    if (pickup.claimedBy !== volunteerName) {
      return response(403, {
        error:
          "Only the volunteer who claimed this pickup can mark it as delivered",
      });
    }

    // 5. Update pickup status conditionally
    const deliveredAt = new Date().toISOString();

    await docClient.send(
      new UpdateCommand({
        TableName: pickupsTable,
        Key: { pickupId },
        UpdateExpression:
          "SET #status = :delivered, deliveredAt = :deliveredAt",
        ConditionExpression: "#status = :claimed AND claimedBy = :volunteer",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":claimed": "claimed",
          ":delivered": "delivered",
          ":volunteer": volunteerName,
          ":deliveredAt": deliveredAt,
        },
        ReturnValues: "ALL_NEW",
      }),
    );

    return response(200, {
      message: "Pickup delivered successfully",
      pickupId,
      volunteerName,
      status: "delivered",
      deliveredAt,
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
