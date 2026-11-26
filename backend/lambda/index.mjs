// Lambda entry point: wires handler.mjs to DynamoDB.
// @aws-sdk v3 is included in the nodejs22.x Lambda runtime.
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { createHandler } from "./handler.mjs";

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
});
const STORES = process.env.STORES_TABLE;
const TOMBSTONE_TTL_S = 90 * 24 * 3600;

const db = {
    // Number of stored records for this code (cheap COUNT query, no item reads).
    async countStores(pk) {
        let count = 0;
        let ExclusiveStartKey;
        do {
            const r = await doc.send(new QueryCommand({
                TableName: STORES,
                KeyConditionExpression: "pk = :pk",
                ExpressionAttributeValues: { ":pk": pk },
                Select: "COUNT",
                ExclusiveStartKey,
            }));
            count += r.Count || 0;
            ExclusiveStartKey = r.LastEvaluatedKey;
        } while (ExclusiveStartKey);
        return count;
    },

    // Last-write-wins per store, decided by the client's updatedAt.
    async putStoresIfNewer(pk, items, syncedAt) {
        await Promise.all(items.map(async (it) => {
            try {
                await doc.send(new PutCommand({
                    TableName: STORES,
                    Item: {
                        pk, slug: it.slug, name: it.name, hiddenAt: it.hiddenAt,
                        updatedAt: it.updatedAt, deleted: it.deleted, syncedAt,
                        ttl: it.deleted ? Math.floor(syncedAt / 1000) + TOMBSTONE_TTL_S : undefined,
                    },
                    ConditionExpression: "attribute_not_exists(pk) OR updatedAt < :u",
                    ExpressionAttributeValues: { ":u": it.updatedAt },
                }));
            } catch (e) {
                if (e.name !== "ConditionalCheckFailedException") throw e;
            }
        }));
    },

    async queryStoresSince(pk, since) {
        const out = [];
        let ExclusiveStartKey;
        do {
            const r = await doc.send(new QueryCommand({
                TableName: STORES,
                IndexName: "bySynced",
                KeyConditionExpression: "pk = :pk AND syncedAt > :s",
                ExpressionAttributeValues: { ":pk": pk, ":s": since },
                ExclusiveStartKey,
            }));
            out.push(...(r.Items || []));
            ExclusiveStartKey = r.LastEvaluatedKey;
        } while (ExclusiveStartKey);
        return out;
    },
};

export const handler = createHandler({ db, now: () => Date.now() });
