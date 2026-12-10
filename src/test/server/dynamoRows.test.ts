import { describe, expect, it } from "vitest";
import {
  readConnection,
  readDeadline,
  readItem,
  readKey,
  readMember,
  readStored
} from "../../server/platform/cloud/dynamoRows";

/** The rows the store reads, checked field by field: a row in another shape is refused by name, never passed on. */
describe("reading the table's rows", () => {
  const summary = {
    createdAt: 1,
    expiresAt: 2,
    factions: ["republic"],
    gameId: "g",
    hostId: "ana",
    inviteCode: "ABCD2345",
    lastTurnAt: 1,
    scenarioId: "s",
    scenarioVersion: "v",
    status: "planning",
    timerMinutes: 0,
    turnNumber: 1
  };

  it("reads each kind of row it wrote", () => {
    expect(readMember({ GSI1SK: "k", summary })).toEqual({ sortKey: "k", summary });
    expect(readDeadline({ at: 5, gameId: "g", turnNumber: 2 })).toEqual({ at: 5, gameId: "g", turnNumber: 2 });
    expect(readConnection({ connectedAt: 1, connectionId: "c", gameId: "g", playerId: "p", ttl: 9 })).toEqual({
      connectedAt: 1,
      connectionId: "c",
      gameId: "g",
      playerId: "p"
    });
    expect(readKey({ PK: "GAME#g", SK: "GAME" })).toEqual({ PK: "GAME#g", SK: "GAME" });
    expect(readItem({ at: 1, body: '{"a":1}', channel: "c", sequence: 3 })).toEqual({
      at: 1,
      channel: "c",
      payload: { a: 1 },
      sequence: 3
    });
  });

  it("refuses a row in another shape, naming the kind and the field", () => {
    expect(() => readMember({ GSI1SK: "k" })).toThrow("has no summary");
    expect(() => readMember({ GSI1SK: "k", summary: { ...summary, status: "lost" } })).toThrow("(status)");
    expect(() => readMember({ GSI1SK: "k", summary: { ...summary, factions: [1] } })).toThrow("(factions)");
    expect(() => readDeadline({ at: 1.5, gameId: "g", turnNumber: 2 })).toThrow("stored deadline row");
    expect(() => readKey({ PK: "GAME#g" })).toThrow("(SK)");
    expect(() => readItem({ at: 1, body: 7, channel: "c", sequence: 3 })).toThrow("(body)");
    expect(() => readItem({ at: 1, body: "{}", channel: "c", enc: 1, sequence: 3 })).toThrow("(enc)");
    expect(() => readStored({ createdAt: 1, hostId: "a", inviteCode: "x", lastTurnAt: 1 })).toThrow("(players)");
  });
});
