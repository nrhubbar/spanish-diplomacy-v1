import { describe, expect, it } from "vitest";
import { inputEnums, operationGroups, refusalStatuses } from "../../../api/operations";
import { chatIntents, reportReasons } from "../../../main/engine/types/chat";
import { onlineTimerMinutes } from "../../../main/game/clock";
import { submissionLimits } from "../../../main/game/commandSchema";
import { actionGroups, actionNames, actionsIn } from "../../../server/http/types";
import { scenario } from "../fixtures";
import { NormalizedSchema } from "@smithy/core/schema";
import { modelled } from "../../../api/serve";
import { CreatePushSubscriptionInput$ } from "../../../api/server/schemas/schemas_0";
import { bodyOf, harness, republic, started } from "./harness";

/** The API's model (model/, generated into src/api) is the contract: requests are read and checked by it. */

const malformed = { body: { code: "malformed" }, status: 400 };
const turn = { factionId: "north", gameId: "g-1", turnNumber: 1 };

describe("the model's rules for a request", () => {
  it("refuses numbers that are not whole, values outside a closed set, and flags that are not true", async () => {
    const h = harness();
    expect(await h.call("ana", "GetTurn", { gameId: "g-1", turnNumber: 1.5 })).toEqual(malformed);
    expect(await h.call("ana", "MarkDraft", { ...turn, draftId: "d", mark: "maybe", revision: 0 })).toEqual(malformed);
    expect(await h.call("ana", "ChatMute", { ...turn, target: "south", undo: false })).toEqual(malformed);
    expect(await h.call("ana", "AssociateSeat", { factionId: "north", gameId: "g-1", move: false })).toEqual(malformed);
    // The same calls, well formed, reach the action (which finds no such game).
    expect((await h.call("ana", "GetTurn", { gameId: "g-1", turnNumber: 1 })).status).toBe(404);
    expect((await h.call("ana", "ChatMute", { ...turn, target: "south", undo: true })).status).toBe(404);
  });

  it("asks GetGame for a game id or an invite code, and CreateGame for an offered timer", async () => {
    const h = harness();
    expect(await h.call("ana", "GetGame", { knownVersion: 1 })).toEqual(malformed);
    expect(await h.call("ana", "CreateGame", { scenarioId: "spain-1936", timerMinutes: 7 })).toEqual(malformed);
    expect((await h.call("ana", "GetGame", { inviteCode: "ABCDEF" })).status).toBe(404);
  });

  it("holds the engine's limits on talk", async () => {
    const h = harness();
    const say = { ...turn, channel: "table", text: "x".repeat(submissionLimits.text + 1) };
    expect(await h.call("ana", "ChatSay", say)).toEqual(malformed);
    const members = Array.from({ length: submissionLimits.members + 1 }, (_, index) => `f${String(index)}`);
    expect(await h.call("ana", "ChatOpenGroup", { ...turn, members })).toEqual(malformed);
    expect(await h.call("ana", "ChatClearReport", { gameId: "g-1", handle: "not-a-handle" })).toEqual(malformed);
  });

  it("drops what the model does not name: the caller is the token's", async () => {
    const h = harness();
    const made = bodyOf(
      await h.call("ana", "CreateGame", {
        hostId: "sub-bea",
        playerId: "sub-bea",
        scenarioId: scenario.id,
        timerMinutes: 0
      })
    );
    expect(made["game"].host).toBe(true);
    expect(bodyOf(await h.call("ana", "GetGame", { gameId: made["gameId"] }))["game"].host).toBe(true);
    const found = bodyOf(await h.call("bea", "GetGame", { inviteCode: made["game"].inviteCode }));
    expect(found["game"].host).toBe(false);
  });
});

describe("what reaches an action", () => {
  it("refuses a type tag, and gives the action only the members the model names, a null as absent", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const orders = { factionId: republic, gameId, orders: [], revision: 1, turnNumber: 1 };
    const say = { channel: "table", factionId: republic, gameId, requestId: "r1", text: "hola", turnNumber: 1 };
    expect(await h.call("ana", "CreateOrders", { ...orders, __type: "x", kind: "other" })).toEqual(malformed);
    expect(await h.call("ana", "ChatSay", { ...say, __type: "x", anything: 1 })).toEqual(malformed);
    expect((await h.call("ana", "CreateOrders", { ...orders, anything: {}, kind: "other" })).status).toBe(200);
    expect((await h.call("ana", "ChatSay", { ...say, to: null })).status).toBe(200);
    // Below the top, the reader keeps what a type tag carries: it is cut to the model before the action.
    const keys = { __type: "x", auth: "a", extra: 1, p256dh: "p" };
    expect(modelled(NormalizedSchema.of(CreatePushSubscriptionInput$), { endpoint: "e", keys, more: null })).toEqual({
      endpoint: "e",
      keys: { auth: "a", p256dh: "p" }
    });
    const push = NormalizedSchema.of(CreatePushSubscriptionInput$);
    expect(modelled(push, { endpoint: null, keys: { auth: "a" } })).toEqual({ keys: { auth: "a" } });
    // An engine shape (a document) is the engine's to judge, and comes as sent.
    expect(modelled(NormalizedSchema.of(15), [1, { a: null }])).toEqual([1, { a: null }]);
  });

  it("refuses a number in an engine shape beyond what JSON holds exactly as malformed, not as a failure", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const huge = 2 ** 64;
    const seat = { factionId: republic, gameId, turnNumber: 1 };
    expect(await h.call("ana", "AdviseTreaty", { ...seat, body: { terms: [{ amount: huge }] } })).toEqual(malformed);
    const order = { factionId: republic, kind: "disband", unitId: huge };
    expect(await h.call("ana", "CreateOrders", { ...seat, orders: [order], revision: 1 })).toEqual(malformed);
  });
});

describe("the model and the code it feeds", () => {
  it("names the engine's own closed sets and timers", () => {
    expect(inputEnums.ChatAsk.intent).toEqual([...chatIntents]);
    expect(inputEnums.ChatReport.reason).toEqual([...reportReasons]);
    expect(onlineTimerMinutes.length).toBeGreaterThan(0);
  });

  it("gives each refusal its status, and the stack and the server one list of actions", () => {
    expect(refusalStatuses["chat-limit"]).toBe(429);
    expect(refusalStatuses["not-host"]).toBe(403);
    expect(refusalStatuses["name-taken"]).toBe(409);
    expect(refusalStatuses.busy).toBe(503);
    expect([...actionNames].sort()).toEqual(Object.keys(operationGroups).sort());
    expect(actionsIn("game")).toHaveLength(16);
    expect(actionGroups.SetName).toBe("profile");
  });
});
