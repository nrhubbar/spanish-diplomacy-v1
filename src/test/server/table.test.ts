import { describe, expect, it } from "vitest";
import { createTableInput, gameExpiry, gameTable, purgedGameOf } from "../../server/store/table";

/** The table as data, and the stream record that says a game expired. */
describe("the table definition", () => {
  it("builds CreateTable from the data the CDK stack reads", () => {
    const input = createTableInput("games");
    expect(input.TableName).toBe("games");
    expect(input.KeySchema.map((key) => key.AttributeName)).toEqual(["PK", "SK"]);
    expect(input.GlobalSecondaryIndexes.map((index) => index.IndexName)).toEqual(
      gameTable.globalSecondaryIndexes.map((index) => index.name)
    );
    expect(input.AttributeDefinitions.map((attribute) => attribute.AttributeName).sort()).toEqual([
      "GSI1PK",
      "GSI1SK",
      "GSI2PK",
      "GSI2SK",
      "PK",
      "SK"
    ]);
    expect(gameTable.ttlAttribute).toBe("ttl");
  });
});

describe("what the cleanup trigger reads", () => {
  const expiry = {
    dynamodb: { Keys: { PK: { S: "GAME#abc" }, SK: { S: "GAME" } }, OldImage: { inviteCode: { S: "CODE1" } } },
    eventName: "REMOVE",
    userIdentity: { principalId: "dynamodb.amazonaws.com", type: "Service" }
  };

  it("names the game DynamoDB expired, and its invite code", () => {
    expect(purgedGameOf(expiry)).toEqual({ gameId: "abc", inviteCode: "CODE1" });
    expect(purgedGameOf({ ...expiry, dynamodb: { Keys: expiry.dynamodb.Keys } })).toEqual({ gameId: "abc" });
    expect(gameExpiry.eventFilter.eventName).toEqual(["REMOVE"]);
  });

  it("ignores every other record: a deletion by us, another item, an insert", () => {
    expect(purgedGameOf({ dynamodb: expiry.dynamodb, eventName: "REMOVE" })).toBeUndefined();
    expect(
      purgedGameOf({ ...expiry, dynamodb: { Keys: { PK: { S: "GAME#abc" }, SK: { S: "TURN#00001" } } } })
    ).toBeUndefined();
    expect(
      purgedGameOf({ ...expiry, dynamodb: { Keys: { PK: { S: "INVITE#x" }, SK: { S: "GAME" } } } })
    ).toBeUndefined();
    expect(purgedGameOf({ ...expiry, eventName: "INSERT" })).toBeUndefined();
    expect(purgedGameOf({})).toBeUndefined();
  });
});
