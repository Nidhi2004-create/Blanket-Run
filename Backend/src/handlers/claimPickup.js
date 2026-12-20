const { docClient } = require("../config/dynamo");
const { response } = require("../utils/response");
const { normalizeName } = require("../utils/normalize");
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

    // 1. Validate request body
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return response(400, {
        error: "Request body must be a JSON object",
      });
    }

    const { pickupId, volunteerName, requestId, teamName } = body;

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

    const cleanVolunteer = volunteerName.trim();
    if (cleanVolunteer.length > 60) {
      return response(400, {
        error: "volunteerName must be at most 60 characters",
      });
    }

    if (teamName !== undefined && teamName !== null) {
      if (typeof teamName !== "string" || teamName.trim().length > 40) {
        return response(400, {
          error: "teamName must be a string of at most 40 characters",
        });
      }
    }

    const cleanTeam = typeof teamName === "string" && teamName.trim() ? teamName.trim() : null;
    const teamKey = cleanTeam ? normalizeName(cleanTeam) : null;

    // 2. Read table names
    const requestsTable = process.env.REQUESTS_TABLE;
    const pickupsTable = process.env.PICKUPS_TABLE;

    if (!requestsTable || !pickupsTable) {
      throw new Error("DynamoDB table environment variables are missing");
    }

    // 3. Get shelter request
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

    // 4. Get pickup details
    const pickupResult = await docClient.send(
      new GetCommand({
        TableName: pickupsTable,
        Key: { pickupId },
        ConsistentRead: true,
      }),
    );

    const pickup = pickupResult.Item;

    if (!pickup) {
      return response(404, {
        error: "Pickup not found",
      });
    }

    if (pickup.status !== "available") {
      return response(409, {
        error: "This pickup is no longer available",
      });
    }

    // 5. Validate pickup quantity
    const pickupQuantity = Number(pickup.quantity);

    if (
      !Number.isInteger(pickupQuantity) ||
      pickupQuantity < 1 ||
      pickupQuantity > 500
    ) {
      return response(400, {
        error: "Pickup quantity must be between 1 and 500",
      });
    }

    // 6. Check item type compatibility
    if (
      pickup.itemType?.toLowerCase() !== shelterRequest.itemType?.toLowerCase()
    ) {
      return response(400, {
        error: "Pickup item type does not match shelter request",
      });
    }

    // 7. Calculate claimed quantity
    const currentClaimed = Number(shelterRequest.claimedQuantity ?? 0);
    const requestedQuantity = Number(shelterRequest.quantity);

    if (
      !Number.isInteger(currentClaimed) ||
      currentClaimed < 0 ||
      !Number.isInteger(requestedQuantity) ||
      requestedQuantity < 1
    ) {
      return response(400, {
        error: "Invalid shelter request quantity",
      });
    }

    const newClaimedQuantity = currentClaimed + pickupQuantity;

    if (newClaimedQuantity > requestedQuantity) {
      return response(409, {
        error: "Pickup quantity exceeds the remaining shelter requirement",
        remainingQuantity: requestedQuantity - currentClaimed,
      });
    }

    // 8. Determine request status
    const newRequestStatus =
      newClaimedQuantity >= requestedQuantity ? "fulfilled" : "open";

    const claimedAt = new Date().toISOString();

    // 9. Atomically update pickup and shelter request
    await docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: requestsTable,
              Key: { requestId },
              UpdateExpression:
                "SET claimedQuantity = :newClaimed, #status = :newStatus, updatedAt = :claimedAt",
              ConditionExpression:
                "#status = :open AND #version = :version AND (attribute_not_exists(claimedQuantity) OR claimedQuantity = :currentClaimed)",
              ExpressionAttributeNames: {
                "#status": "status",
                "#version": "version",
              },
              ExpressionAttributeValues: {
                ":newClaimed": newClaimedQuantity,
                ":newStatus": newRequestStatus,
                ":claimedAt": claimedAt,
                ":open": "open",
                ":version": shelterRequest.version,
                ":currentClaimed": currentClaimed,
              },
            },
          },
          {
            Update: {
              TableName: pickupsTable,
              Key: { pickupId },
              UpdateExpression:
                "SET #status = :claimed, claimedBy = :volunteer, claimedByKey = :volunteerKey, teamName = :teamName, teamKey = :teamKey, claimedAt = :claimedAt, requestId = :requestId, requestVersion = :requestVersion",
              ConditionExpression: "#status = :available",
              ExpressionAttributeNames: {
                "#status": "status",
              },
              ExpressionAttributeValues: {
                ":available": "available",
                ":claimed": "claimed",
                ":volunteer": cleanVolunteer,
                ":volunteerKey": normalizeName(cleanVolunteer),
                ":teamName": cleanTeam,
                ":teamKey": teamKey,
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
      volunteerName: cleanVolunteer,
      claimedBy: cleanVolunteer,
      teamName: cleanTeam,
      requestId,
      pickupQuantity,
      claimedQuantity: newClaimedQuantity,
      requestedQuantity,
      remainingQuantity: requestedQuantity - newClaimedQuantity,
      requestStatus: newRequestStatus,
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

    return response(500, {
      error: "Internal server error",
    });
  }
};
