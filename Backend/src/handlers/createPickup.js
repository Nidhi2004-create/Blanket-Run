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

    const { quantity, collectionPoint, area } = body;
    const itemType =
      typeof body.itemType === "string"
        ? body.itemType.toLowerCase().trim()
        : body.itemType;
    // Validate item type
    if (
      typeof itemType !== "string" ||
      !["blanket", "jacket"].includes(itemType.toLowerCase())
    ) {
      return response(400, {
        error: "Item type must be blanket or jacket",
      });
    }

    // Validate quantity
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      quantity > 500
    ) {
      return response(400, {
        error: "Quantity must be a positive integer between 1 and 500",
      });
    }

    // Validate collection point
    if (
      typeof collectionPoint !== "string" ||
      !collectionPoint.trim() ||
      collectionPoint.trim().length > 60
    ) {
      return response(400, {
        error: "Valid collection point is required (maximum 60 characters)",
      });
    }

    // Validate area
    if (typeof area !== "string" || !area.trim()) {
      return response(400, {
        error: "Valid area is required",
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
