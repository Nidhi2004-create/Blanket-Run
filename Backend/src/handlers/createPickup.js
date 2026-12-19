const { PutCommand } = require("@aws-sdk/lib-dynamodb");

const { docClient } = require("../config/dynamo");
const { randomUUID } = require("crypto");
const { response } = require("../utils/response");

// Route handler
exports.handler = async (event) => {
  try {
    // data sent by  frontend
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, {
        error: "Invalid JSON in request body",
      });
    }

    const { itemType, quantity, collectionPoint, area } = body;

    // Validate  input
    if (
      !["blanket", "jacket"].includes(itemType) ||
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      quantity > 500 ||
      typeof collectionPoint !== "string" ||
      !collectionPoint.trim() ||
      collectionPoint.trim().length > 60 ||
      typeof area !== "string" ||
      !area.trim()
    ) {
      return response(400, {
        error:
          "Please provide valid item type, quantity, collection point and area",
      });
    }

    // pickup object
    const pickup = {
      pickupId: randomUUID(),
      itemType,
      quantity,
      collectionPoint: collectionPoint.trim(),
      area: area.trim(),
      status: "available",
      createdAt: new Date().toISOString(),
      claimedBy: null,
      claimedAt: null,
      requestId: null,
      requestVersion: null,
      deliveredAt: null,
    };

    // Saving pickup
    await docClient.send(
      new PutCommand({
        TableName: process.env.PICKUPS_TABLE,
        Item: pickup,
      }),
    );

    return response(201, pickup);
  } catch (error) {
    console.error("Error creating pickup:", error);

    if (error instanceof SyntaxError) {
      return response(400, {
        error: "Invalid JSON request body",
      });
    }

    return response(500, {
      error: "Unable to create pickup",
    });
}
};
