import { DeleteCommand, type DynamoDBDocumentClient, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { PlayerId } from "../../../main/game/types";
import { hashOf, subscriptionTtlSeconds, type PushStore, type PushSubscription } from "../../notify/store";

export function createDynamoPushStore({
  client,
  tableName
}: {
  readonly client: DynamoDBDocumentClient;
  readonly tableName: string;
}): PushStore {
  const send = client.send.bind(client) as (
    command: unknown
  ) => Promise<{ readonly Attributes?: unknown; readonly Items?: readonly Record<string, unknown>[] }>;
  const partition = (playerId: PlayerId): string => `PUSH#${playerId}`;
  const list = async (playerId: PlayerId): Promise<readonly PushSubscription[]> => {
    // A player holds at most a handful: one consistent page is the whole partition.
    const page = await send(
      new QueryCommand({
        ConsistentRead: true,
        ExpressionAttributeValues: { ":pk": partition(playerId), ":sk": "SUB#" },
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        TableName: tableName
      })
    );
    return (page.Items ?? []).map((row) => ({
      auth: row["auth"] as string,
      endpoint: row["endpoint"] as string,
      p256dh: row["p256dh"] as string
    }));
  };
  return {
    add: async (playerId, subscription, now, limit) => {
      const mine = await list(playerId);
      const had = mine.some((held) => held.endpoint === subscription.endpoint);
      if (!had && mine.length >= limit) return "too-many";
      await send(
        new PutCommand({
          Item: {
            auth: subscription.auth,
            endpoint: subscription.endpoint,
            p256dh: subscription.p256dh,
            PK: partition(playerId),
            SK: `SUB#${hashOf(subscription.endpoint)}`,
            ttl: Math.floor(now / 1000) + subscriptionTtlSeconds
          },
          TableName: tableName
        })
      );
      return had ? "refreshed" : "added";
    },
    list,
    remove: async (playerId, endpoint) => {
      const result = await send(
        new DeleteCommand({
          Key: { PK: partition(playerId), SK: `SUB#${hashOf(endpoint)}` },
          ReturnValues: "ALL_OLD",
          TableName: tableName
        })
      );
      return result.Attributes !== undefined;
    }
  };
}
