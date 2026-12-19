const { docClient } = require("../config/dynamo");
const { response } = require("../utils/response");
const { GetCommand, TransactWriteCommand } = require("@aws-sdk/lib-dynamodb");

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
    const { pickupId, volunteerName, requestId } = body;

    if (
      typeof pickupId !== "string" ||
      !pickupId.trim() ||
      typeof volunteerName !== "string" ||
      !volunteerName.trim() ||
      typeof requestId !== "string" ||
      !requestId.trim()
    ) {
      return response(400, {
        error: "pickupId, volunteerName and requestId are required",
      });
    }

    // 2. Read table names
    const requestsTable = process.env.REQUESTS_TABLE;
    const pickupsTable = process.env.PICKUPS_TABLE;

    if (!requestsTable || !pickupsTable) {
      throw new Error("DynamoDB table environment variables are missing");
    }

    // 3. Read shelter request
    const requestResult = await docClient.send(
      new GetCommand({
        TableName: requestsTable,
        Key: { requestId },
        ConsistentRead: true,
      }),
    );

    const shelterRequest = requestResult.Item;

    if (!shelterRequest) {
      return response(404, {
        error: "Shelter request not found",
      });
    }

    if (shelterRequest.status !== "open") {
      return response(409, {
        error: "This shelter request is no longer open",
      });
    }

    // 4. Generate claim timestamp
    const claimedAt = new Date().toISOString();

    // 5. Atomically claim pickup and verify request version
    await docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            ConditionCheck: {
              TableName: requestsTable,
              Key: { requestId },
              ConditionExpression: "#status = :open AND #version = :version",
              ExpressionAttributeNames: {
                "#status": "status",
                "#version": "version",
              },
              ExpressionAttributeValues: {
                ":open": "open",
                ":version": shelterRequest.version,
              },
            },
          },
          {
            Update: {
              TableName: pickupsTable,
              Key: { pickupId },
              UpdateExpression:
                "SET #status = :claimed, claimedBy = :volunteer, claimedAt = :claimedAt, requestId = :requestId, requestVersion = :requestVersion",
              ConditionExpression: "#status = :available",
              ExpressionAttributeNames: {
                "#status": "status",
              },
              ExpressionAttributeValues: {
                ":available": "available",
                ":claimed": "claimed",
                ":volunteer": volunteerName,
                ":claimedAt": claimedAt,
                ":requestId": requestId,
                ":requestVersion": shelterRequest.version,
              },
            },
          },
        ],
      }),
    );

    return response(200, {
      message: "Pickup claimed successfully",
      pickupId,
      volunteerName,
      requestId,
      requestVersion: shelterRequest.version,
      claimedAt,
      status: "claimed",
    });
  } catch (error) {
    console.error("Claim pickup error:", error);

    if (error.name === "TransactionCanceledException") {
      return response(409, {
        error:
          "Pickup is unavailable or shelter request has changed. Please refresh and try again.",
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
