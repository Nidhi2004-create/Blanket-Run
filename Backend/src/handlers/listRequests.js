const { docClient } = require("../config/dynamo");
const { ScanCommand } = require("@aws-sdk/lib-dynamodb");
const { response } = require("../utils/response");

exports.handler = async (event) => {
  try {
    const params = event.queryStringParameters || {};

    const { status: rawStatus = "open", shelterName, itemType } = params;
    if (typeof rawStatus !== "string") {
      return response(400, {
        error: "Status must be valid text",
      });
    }

    const status = rawStatus.toLowerCase().trim();
    const validStatus = ["open", "fulfilled", "cancelled", "all"];

    if (
      (shelterName !== undefined &&
        (typeof shelterName !== "string" || !shelterName.trim())) ||
      (itemType !== undefined &&
        (typeof itemType !== "string" || !itemType.trim()))
    ) {
      return response(400, {
        error: "Shelter name and item type must be valid text",
      });
    }

    if (
      itemType !== undefined &&
      !["blanket", "jacket"].includes(itemType.trim().toLowerCase())
    ) {
      return response(400, {
        error: "Item type must be blanket or jacket",
      });
    }

    if (!validStatus.includes(status)) {
      return response(400, {
        error: "Invalid status. Use open, fulfilled, cancelled or all",
      });
    }

    const filters = [];
    const expressionNames = {};
    const expressionValues = {};
    if (status !== "all") {
      filters.push("#status = :status");
      expressionNames["#status"] = "status";
      expressionValues[":status"] = status;
    }
    if (shelterName) {
      filters.push("#shelterName = :shelterName");
      expressionNames["#shelterName"] = "shelterName";
      expressionValues[":shelterName"] = shelterName.trim();
    }
    if (itemType) {
      filters.push("#itemType = :itemType");
      expressionNames["#itemType"] = "itemType";
      expressionValues[":itemType"] = itemType.trim().toLowerCase();
    }
    if (!process.env.REQUESTS_TABLE) {
      throw new Error("REQUESTS_TABLE environment variable is missing");
    }
    const scanParams = {
      TableName: process.env.REQUESTS_TABLE,
    };

    if (filters.length > 0) {
      scanParams.FilterExpression = filters.join(" AND ");
      scanParams.ExpressionAttributeNames = expressionNames;
      scanParams.ExpressionAttributeValues = expressionValues;
    }
    let requests = [];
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

      requests.push(...(result.Items || []));

      lastEvaluatedKey = result.LastEvaluatedKey;
    } while (lastEvaluatedKey);

    requests.sort((a, b) => {
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return response(200, { requests });
  } catch (error) {
    console.error("Error fetching requests:", error);

    return response(500, {
      error: "Failed to fetch requests",
    });
  }
};
