import { describe, expect, it } from "vitest";
import { handle } from "../../../server/http/handlers";
import { resolveTurn, sweepDeadlines, type TurnDeps } from "../../../server/turn";
import type { GameId } from "../../../main/game/types";
import { scenario, scenarioVersion } from "../fixtures";
import { bodyOf, harness, type Harness, north, people, republic, started } from "./harness";

const minute = 60_000;

/** The turn service on the harness's store and clock, as the sweep runs it. */
function turnDeps(h: Harness): TurnDeps {
  return {
    entropy: () =>
      Promise.resolve({ nextPlanning: new Uint8Array(32).fill(7), resolution: new Uint8Array(32).fill(9) }),
    log: () => undefined,
    now: () => h.clock.now,
    scenarios: () => ({ scenario, version: scenarioVersion }),
    stage: "test",
    store: h.store
  };
}

const stop = (h: Harness, person: "ana" | "bea", factionId: string, gameId: string, revision = 0) =>
  h.call(person, "StopSeat", { factionId, gameId, revision, turnNumber: 1 });
const reopen = (h: Harness, person: "ana" | "bea", factionId: string, gameId: string, turnNumber = 1) =>
  h.call(person, "StartSeat", { factionId, gameId, reopen: true, turnNumber });
/** The last person's End Turn when the turn service is down: the turn stays unresolved with its due-now row. */
const stopWithoutResolver = (h: Harness, person: "ana" | "bea", factionId: string, gameId: string) =>
  handle(
    "StopSeat",
    { ...h.deps, startJob: () => Promise.reject(new Error("down")) },
    { playerId: people[person] },
    { factionId, gameId, revision: 0, turnNumber: 1 }
  );
const ordersOf = async (h: Harness, gameId: string, factionId: string) =>
  (await h.store.loadGame(gameId as GameId, { now: h.clock.now, turns: "none" }))?.record.orders[factionId as never];

describe("StartSeat with reopen", () => {
  it("takes End Turn back for a seat while others still plan: orders save again and it can be sent again", async () => {
    const h = harness();
    const { gameId } = await started(h, 30);
    const row = await h.store.getDeadline(gameId as GameId);
    await stop(h, "ana", republic, gameId);
    const reopened = bodyOf(await reopen(h, "ana", republic, gameId))["game"];
    expect(reopened.seats[0].planning).toBe(true);
    // The turn's own deadline was never touched.
    expect(await h.store.getDeadline(gameId as GameId)).toEqual(row);
    const saved = await ordersOf(h, gameId, republic);
    expect(saved?.ended).toBe(false);
    expect(saved?.revision).toBe(1);
    expect(
      (await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [], revision: 2, turnNumber: 1 }))
        .status
    ).toBe(200);
    // A late copy of the first End Turn (its revision is old) does not end the seat again.
    expect(bodyOf(await stop(h, "ana", republic, gameId, 0))).toEqual({ code: "wrong-revision" });
    expect(bodyOf(await stop(h, "ana", republic, gameId, 2))["game"].seats[0].planning).toBe(false);
  });

  it("repeats safely, and leaves a plain StartSeat on a sent seat refused as before", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await stop(h, "ana", republic, gameId);
    expect(bodyOf(await h.call("ana", "StartSeat", { factionId: republic, gameId, turnNumber: 1 }))).toEqual({
      code: "turn-ended"
    });
    const first = bodyOf(await reopen(h, "ana", republic, gameId))["game"];
    expect(bodyOf(await reopen(h, "ana", republic, gameId))["game"].version).toBe(first.version);
  });

  it("is for the seat's own holder only, and only for the turn being planned", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await stop(h, "ana", republic, gameId);
    expect(bodyOf(await reopen(h, "bea", republic, gameId))).toEqual({ code: "not-your-seat" });
    expect(bodyOf(await reopen(h, "ana", republic, gameId, 4))).toEqual({ code: "wrong-turn" });
    expect(
      bodyOf(await h.call("stranger", "StartSeat", { factionId: republic, gameId, reopen: true, turnNumber: 1 }))
    ).toEqual({ code: "unknown-game" });
  });

  it("is refused once the turn has been played (wrong-turn), and once time is up (deadline-passed)", async () => {
    const h = harness();
    const { gameId } = await started(h, 10);
    await stop(h, "ana", republic, gameId);
    await stop(h, "bea", north, gameId);
    expect(bodyOf(await reopen(h, "ana", republic, gameId))).toEqual({ code: "wrong-turn" });
    // Turn 2: ana sends, bea does not, and the deadline passes before the sweep gets there.
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 2 });
    h.clock.now += 11 * minute;
    expect(
      bodyOf(await h.call("ana", "StartSeat", { factionId: republic, gameId, reopen: true, turnNumber: 2 }))
    ).toEqual({ code: "deadline-passed" });
  });

  it("replaces the due-now row the last End Turn wrote with the turn's own deadline, so the sweep leaves it alone", async () => {
    const h = harness();
    const { gameId } = await started(h, 30);
    const own = await h.store.getDeadline(gameId as GameId);
    await stop(h, "bea", north, gameId);
    await stopWithoutResolver(h, "ana", republic, gameId);
    expect((await h.store.getDeadline(gameId as GameId))?.at).toBe(h.clock.now);
    h.clock.now += 5_000;
    expect((await reopen(h, "ana", republic, gameId)).status).toBe(200);
    expect(await h.store.getDeadline(gameId as GameId)).toEqual(own);
    // The sweep finds nothing due: the turn is not played over the reopened seat.
    const swept = await sweepDeadlines(turnDeps(h));
    expect(swept.requested).toEqual([]);
    expect(
      (await h.store.loadGame(gameId as GameId, { now: h.clock.now, turns: "none" }))?.record.state.turnNumber
    ).toBe(1);
    // Sent again and changed: the turn resolves with the seat's orders.
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 1, turnNumber: 1 });
    expect(
      (await h.store.loadGame(gameId as GameId, { now: h.clock.now, turns: "none" }))?.record.state.turnNumber
    ).toBe(2);
  });

  it("clears the row in a game with no timer, and the turn waits for the seat", async () => {
    const h = harness();
    const { gameId } = await started(h, 0);
    await stop(h, "bea", north, gameId);
    await stopWithoutResolver(h, "ana", republic, gameId);
    expect(await h.store.getDeadline(gameId as GameId)).toBeDefined();
    await reopen(h, "ana", republic, gameId);
    expect(await h.store.getDeadline(gameId as GameId)).toBeUndefined();
    expect((await sweepDeadlines(turnDeps(h))).requested).toEqual([]);
    expect((await resolveTurn(turnDeps(h), gameId as GameId, "all-sent")).outcome).toBe("not-ready");
  });

  it("loses cleanly when the turn service resolved first, and wins cleanly when it did not", async () => {
    const lost = harness();
    const one = await started(lost, 30);
    await stop(lost, "bea", north, one.gameId);
    await stopWithoutResolver(lost, "ana", republic, one.gameId);
    // The sweep gets there first.
    await resolveTurn(turnDeps(lost), one.gameId as GameId, "deadline", { turnNumber: 1 });
    expect(bodyOf(await reopen(lost, "ana", republic, one.gameId))).toEqual({ code: "wrong-turn" });
    const won = harness();
    const two = await started(won, 30);
    await stop(won, "bea", north, two.gameId);
    await stopWithoutResolver(won, "ana", republic, two.gameId);
    // The reopen lands first; the turn service, asking for the all-sent reason or the deadline's, finds the turn not ready.
    expect((await reopen(won, "ana", republic, two.gameId)).status).toBe(200);
    expect((await resolveTurn(turnDeps(won), two.gameId as GameId, "all-sent")).outcome).toBe("not-ready");
    expect((await resolveTurn(turnDeps(won), two.gameId as GameId, "deadline", { turnNumber: 1 })).outcome).toBe(
      "not-ready"
    );
  });

  it("is tied to the revision the player saw: a slow first reopen cannot undo a re-send", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await stop(h, "ana", republic, gameId);
    const first = await h.call("ana", "StartSeat", {
      factionId: republic,
      gameId,
      reopen: true,
      revision: 0,
      turnNumber: 1
    });
    expect(first.status).toBe(200);
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 1, turnNumber: 1 });
    // The first attempt arrives again (a retry) after the re-send: the seat stays sent.
    expect(
      bodyOf(
        await h.call("ana", "StartSeat", { factionId: republic, gameId, reopen: true, revision: 0, turnNumber: 1 })
      )
    ).toEqual({ code: "wrong-revision" });
    expect((await ordersOf(h, gameId, republic))?.ended).toBe(true);
    // Without a revision (an old client) it is unguarded.
    expect((await reopen(h, "ana", republic, gameId)).status).toBe(200);
  });

  it("shows the seat's holder whether it may take its orders back, and stops offering at the limit", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const view = async (): Promise<{ reopenable?: boolean }> =>
      (bodyOf(await h.call("ana", "GetGame", { gameId }))["game"] as { seats: { reopenable?: boolean }[] })
        .seats[0] as { reopenable?: boolean };
    expect((await view()).reopenable).toBeUndefined();
    await stop(h, "ana", republic, gameId);
    expect((await view()).reopenable).toBe(true);
    for (let round = 0; round < 5; round += 1) {
      expect((await reopen(h, "ana", republic, gameId)).status).toBe(200);
      const revision = (await ordersOf(h, gameId, republic))!.revision;
      await h.call("ana", "StopSeat", { factionId: republic, gameId, revision, turnNumber: 1 });
    }
    expect((await view()).reopenable).toBeUndefined();
    expect(bodyOf(await reopen(h, "ana", republic, gameId))).toEqual({ code: "too-many-changes" });
  });

  it("counts as acting: a seat that reopens and sends again keeps the game from going idle", async () => {
    const h = harness();
    const { gameId } = await started(h, 0);
    await stop(h, "bea", north, gameId);
    await stopWithoutResolver(h, "ana", republic, gameId);
    await reopen(h, "ana", republic, gameId);
    expect((await ordersOf(h, gameId, republic))?.revision).toBe(1);
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 1, turnNumber: 1 });
    const after = await h.store.loadGame(gameId as GameId, { now: h.clock.now, turns: "none" });
    expect(after?.record.idleTurns).toBe(0);
  });
});
