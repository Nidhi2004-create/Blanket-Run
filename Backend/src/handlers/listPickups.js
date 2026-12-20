const { ScanCommand } = require("@aws-sdk/lib-dynamodb");
const { docClient } = require("../config/dynamo");
const { response } = require("../utils/response");

exports.handler = async (event) => {
  try {
    // query parameters
    const params = event.queryStringParameters || {};
    const {
      status: rawStatus = "available",
      area,
      claimedBy,
      collectionPoint,
      itemType,
      requestId,
    } = params;
    if (typeof rawStatus !== "string") {
      return response(400, {
        error: "Status must be valid text",
      });
    }

    const status = rawStatus.toLowerCase().trim();

    // Validate status
    const validStatus = ["available", "claimed", "delivered", "all"];

    if (!validStatus.includes(status)) {
      return response(400, {
        error: "Invalid status. Use available, claimed, delivered or all",
      });
    }
    const optionalFilters = { area, claimedBy, collectionPoint, requestId };

    if (
      itemType !== undefined &&
      (typeof itemType !== "string" ||
        !["blanket", "jacket"].includes(itemType.trim().toLowerCase()))
    ) {
      return response(400, {
        error: "Item type must be blanket or jacket",
      });
    }

    for (const [field, value] of Object.entries(optionalFilters)) {
      if (value !== undefined && (typeof value !== "string" || !value.trim())) {
        return response(400, {
          error: `${field} must be valid text`,
        });
      }
    }
    //  DynamoDB filters
    const filters = [];
    const expressionNames = {};
    const expressionValues = {};

    // filter by status unless status is all
    if (status !== "all") {
      filters.push("#status = :status");
      expressionNames["#status"] = "status";
      expressionValues[":status"] = status;
    }

    // by area
    if (area) {
      filters.push("#area = :area");
      expressionNames["#area"] = "area";
      expressionValues[":area"] = area.trim();
    }

    // by volunteer name
    if (claimedBy) {
      filters.push("#claimedBy = :claimedBy");
      expressionNames["#claimedBy"] = "claimedBy";
      expressionValues[":claimedBy"] = claimedBy.trim();
    }

    // by collection point
    if (collectionPoint) {
      filters.push("#collectionPoint = :collectionPoint");
      expressionNames["#collectionPoint"] = "collectionPoint";
      expressionValues[":collectionPoint"] = collectionPoint.trim();
    }

    if (itemType) {
      filters.push("#itemType = :itemType");
      expressionNames["#itemType"] = "itemType";
      expressionValues[":itemType"] = itemType.trim().toLowerCase();
    }

    if (requestId) {
      filters.push("#requestId = :requestId");
      expressionNames["#requestId"] = "requestId";
      expressionValues[":requestId"] = requestId.trim();
    }

    if (!process.env.PICKUPS_TABLE) {
      throw new Error("PICKUPS_TABLE environment variable is missing");
    }
    const scanParams = {
      TableName: process.env.PICKUPS_TABLE,
    };

    // addfilters
    if (filters.length > 0) {
      scanParams.FilterExpression = filters.join(" AND ");
      scanParams.ExpressionAttributeNames = expressionNames;
      scanParams.ExpressionAttributeValues = expressionValues;
    }

    // pickups Retrieve
    let pickups = [];
    let lastEvaluatedKey;

    do {
      const result = await docClient.send(
        new ScanCommand({
          ...scanParams,
          ...(lastEvaluatedKey && {
            ExclusiveStartKey: lastEvaluatedKey,
          }),
        }),
      );

      pickups.push(...(result.Items || []));

      lastEvaluatedKey = result.LastEvaluatedKey;
    } while (lastEvaluatedKey);

    pickups.sort((a, b) => {
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return response(200, { pickups });
  } catch (error) {
    console.error("Error fetching pickups:", error);

    return response(500, {
      error: "Failed to fetch pickups",
    });
  }
};
