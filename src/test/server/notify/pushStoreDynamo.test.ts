import { GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PlayerId } from "../../../main/game/types";
import { createDynamoPushStore } from "../../../server/platform/cloud/dynamoPushStore";
import { subscriptionTtlSeconds } from "../../../server/notify/store";
import { type Emulator, localClient, requireEmulator, startDynamoLocal } from "../dynamoLocal";
import { makeTable } from "../fixtures";

/** The push store on DynamoDB Local: the keys, the expiry, the cap, and nothing that leaks into an index or another player. */
const emulator: Emulator | undefined = await startDynamoLocal();
afterAll(() => {
  emulator?.stop();
});
const suite = emulator === undefined ? describe.skip : describe;

describe("the emulator for the push store", () => {
  it("is there when CI runs these tests", () => {
    requireEmulator(emulator);
  });
});

suite("the DynamoDB push store", () => {
  const client = localClient(emulator?.endpoint ?? "");
  const table = `push-${String(process.pid)}-${Date.now().toString(36)}`;
  beforeAll(async () => {
    await makeTable(client, table);
  }, 60_000);
  const store = createDynamoPushStore({ client, tableName: table });
  const sub = (id: string) => ({ auth: "a", endpoint: `https://fcm.googleapis.com/${id}`, p256dh: "p" });
  const ana = "ana" as PlayerId;
  const bea = "bea" as PlayerId;

  it("adds, refreshes, lists and removes one player's subscriptions, apart from another's", async () => {
    expect(await store.add(ana, sub("1"), 1_000_000, 5)).toBe("added");
    expect(await store.add(ana, sub("1"), 2_000_000, 5)).toBe("refreshed");
    expect(await store.add(bea, sub("1"), 1_000_000, 5)).toBe("added");
    expect(await store.list(ana)).toEqual([sub("1")]);
    expect(await store.remove(ana, sub("1").endpoint)).toBe(true);
    expect(await store.remove(ana, sub("1").endpoint)).toBe(false);
    expect(await store.list(ana)).toEqual([]);
    expect(await store.list(bea)).toEqual([sub("1")]);
  });

  it("refuses a sixth, and keeps its rows in the player's own partition with an expiry and no index key", async () => {
    for (let i = 0; i < 5; i += 1)
      expect(await store.add("cara" as PlayerId, sub(`c${String(i)}`), 3_000_000, 5)).toBe("added");
    expect(await store.add("cara" as PlayerId, sub("c9"), 3_000_000, 5)).toBe("too-many");
    expect(await store.list("cara" as PlayerId)).toHaveLength(5);
    const rows =
      (
        await client.send(
          new QueryCommand({
            ConsistentRead: true,
            ExpressionAttributeValues: { ":pk": "PUSH#cara" },
            KeyConditionExpression: "PK = :pk",
            TableName: table
          })
        )
      ).Items ?? [];
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row["SK"]).toMatch(/^SUB#[\w-]{43}$/u);
      expect(row["ttl"]).toBe(3_000 + subscriptionTtlSeconds);
      expect(Object.keys(row).filter((key) => key.startsWith("GSI"))).toEqual([]);
    }
    expect(
      (await client.send(new GetCommand({ Key: { PK: "PUSH#cara", SK: "GAME" }, TableName: table }))).Item
    ).toBeUndefined();
  });
});
