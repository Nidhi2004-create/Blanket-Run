const { docClient } = require("../config/dynamo");
const { PutCommand } = require("@aws-sdk/lib-dynamodb");
const { randomUUID } = require("crypto");
const { response } = require("../utils/response");

exports.handler = async (event) => {
  try {
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, {
        error: "Invalid JSON in request body",
      });
    }
    const { shelterName, itemType, quantity, area, neededBy } = body;

    // Validate required fields
    if (
      !shelterName ||
      !itemType ||
      quantity === undefined ||
      quantity === null ||
      !area ||
      !neededBy
    ) {
      return response(400, {
        error: "All fields are required",
      });
    }

    if (
      typeof shelterName !== "string" ||
      typeof area !== "string" ||
      !shelterName.trim() ||
      !area.trim()
    ) {
      return response(400, {
        error: "Shelter name and area must be valid text",
      });
    }

    if (
      typeof itemType !== "string" ||
      !["blanket", "jacket"].includes(itemType.trim().toLowerCase())
    ) {
      return response(400, {
        error: "Item type must be blanket or jacket",
      });
    }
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

    const neededByDate = new Date(neededBy);

    if (isNaN(neededByDate.getTime())) {
      return response(400, {
        error: "Invalid neededBy date",
      });
    }

    const requestId = randomUUID();
    const timestamp = new Date().toISOString();
    const requestItem = {
      requestId,
      shelterName: shelterName.trim(),
      itemType: itemType.toLowerCase().trim(),
      quantity: Number(quantity),
      claimedQuantity: 0,
      area: area.trim(),
      neededBy: neededByDate.toISOString(),
      status: "open",
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await docClient.send(
      new PutCommand({
        TableName: process.env.REQUESTS_TABLE,
        Item: requestItem,
      }),
    );
    return response(201, {
      message: "Request created successfully",
      request: requestItem,
    });
  } catch (error) {
    console.error("Error creating request:", error);

    if (error instanceof SyntaxError) {
      return response(400, {
        error: "Invalid JSON request body",
      });
    }

    return response(500, {
      error: "Failed to create request",
    });
  }
};
