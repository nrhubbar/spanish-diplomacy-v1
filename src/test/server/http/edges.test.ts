import { describe, expect, it } from "vitest";
import { actionNames, handle } from "../../../server/http/handlers";
import type { GameStore } from "../../../server/store/port";
import { scenario } from "../fixtures";
import { bodyOf, harness, lobby, north, people, readyGuests, republic, south, started, type Harness } from "./harness";

/** Ends a game the way a win would: the store holds it as ended. */
async function end(h: Harness, gameId: string): Promise<void> {
  const stored = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
  if (stored === undefined) throw new Error("no game");
  const saved = await h.store.saveGame(
    { ...stored.record, clocks: {}, orders: {}, status: "ended", version: stored.record.version + 1 },
    stored.record.version,
    h.clock.now
  );
  if (!saved.ok) throw new Error("not saved");
}

describe("every action", () => {
  it.each(actionNames.filter((name) => name !== "ListGames" && name !== "CreateGame" && name !== "GetProfile"))(
    "refuses a body that is not what it takes: %s",
    async (name) => {
      const h = harness();
      for (const body of [
        {},
        { gameId: 7 },
        { gameId: ["g-1"], factionId: ["x"], turnNumber: "1" },
        "text",
        7,
        null,
        []
      ]) {
        expect(await h.call("ana", name, body)).toEqual({ body: { code: "malformed" }, status: 400 });
      }
    }
  );

  it("refuses CreateGame and ListGames bodies of the wrong kind", async () => {
    const h = harness();
    expect((await h.call("ana", "CreateGame", "text")).status).toBe(400);
    expect((await h.call("ana", "ListGames", { nextToken: 7 })).status).toBe(400);
  });

  it("refuses a name it does not know", async () => {
    expect(await harness().call("ana", "DropTable", {})).toEqual({ body: { code: "unknown-action" }, status: 404 });
  });
});

describe("a game that is over", () => {
  it("shows as ENDED and takes no more seats, orders or requests", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h);
    await end(h, gameId);
    const shown = bodyOf(await h.call("ana", "GetGame", { gameId }))["game"];
    expect(shown.status).toBe("ENDED");
    expect(shown.deadline).toBeUndefined();
    expect(shown.seats.every((seat: { planning: boolean }) => !seat.planning)).toBe(true);
    for (const [person, action, body] of [
      ["ana", "StartGame", { gameId }],
      ["ana", "StopGame", { gameId }],
      ["bea", "AssociateSeat", { factionId: south, gameId, inviteCode }],
      ["ana", "DisassociateSeat", { factionId: republic, gameId }],
      ["ana", "StartSeat", { factionId: republic, gameId, turnNumber: 1 }],
      ["ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 }],
      ["ana", "CreateOrders", { factionId: republic, gameId, orders: [], revision: 1, turnNumber: 1 }],
      ["cara", "RequestSeat", { factionId: south, gameId, inviteCode }],
      ["ana", "ApproveSeat", { factionId: south, gameId }]
    ] as const) {
      expect(bodyOf(await h.call(person, action, body))).toEqual({ code: "game-ended" });
    }
    expect(bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 1 }))["turn"].board).toBeDefined();
  });
});

describe("a game the turn service stopped", () => {
  it("shows STOPPED with the reason it gave, and the host resumes it with StartGame", async () => {
    const h = harness();
    const { gameId } = await started(h, 10);
    const stored = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    if (stored === undefined) throw new Error("no game");
    const stoppedRecord = {
      ...stored.record,
      status: "stopped",
      stopReason: "idle",
      version: stored.record.version + 1
    } as never;
    await h.store.saveGame(stoppedRecord, stored.record.version, h.clock.now);
    const shown = bodyOf(await h.call("bea", "GetGame", { gameId }))["game"];
    expect(shown).toMatchObject({ reason: "idle", status: "STOPPED" });
    expect(bodyOf(await h.call("bea", "StartGame", { gameId }))).toEqual({ code: "not-host" });
    const resumed = bodyOf(await h.call("ana", "StartGame", { gameId }))["game"];
    expect(resumed.status).toBe("PLAYING");
    expect(resumed.deadline).toBe(h.clock.now + 20 * 60_000);
  });
});

describe("resuming", () => {
  it("clears the reason and the idle count, and starts every clock with the turn", async () => {
    const h = harness();
    const { gameId } = await started(h, 10);
    const stored = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    if (stored === undefined) throw new Error("no game");
    await h.store.saveGame(
      {
        ...stored.record,
        clocks: {},
        idleTurns: 3,
        status: "stopped",
        stopReason: "idle",
        version: stored.record.version + 1
      } as never,
      stored.record.version,
      h.clock.now
    );
    h.clock.now += 60_000;
    await h.call("ana", "StartGame", { gameId });
    const after = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    expect(after?.record).toMatchObject({ idleTurns: 0, status: "planning" });
    expect(after?.record.stopReason).toBeUndefined();
    expect(Object.values(after?.record.clocks ?? {}).every((clock) => clock?.runningSince === h.clock.now)).toBe(true);
  });

  it("refuses at StartGame a game stopped because this server lacks its rules", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const stored = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    if (stored === undefined) throw new Error("no game");
    await h.store.saveGame(
      { ...stored.record, status: "stopped", stopReason: "needs-version", version: stored.record.version + 1 } as never,
      stored.record.version,
      h.clock.now
    );
    expect(bodyOf(await h.call("ana", "StartGame", { gameId }))).toEqual({ code: "version-mismatch" });
    expect(bodyOf(await h.call("ana", "GetGame", { gameId }))["game"]).toMatchObject({
      reason: "needs-version",
      status: "STOPPED"
    });
  });

  it("starts the clocks of a new game with its first turn", async () => {
    const h = harness();
    const { gameId } = await lobby(h, 30);
    await h.call("ana", "StartGame", { gameId });
    const stored = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    expect(stored?.record.clocks[republic]?.runningSince).toBe(h.clock.now);
  });

  it("does not count taking over a seat as acting", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h);
    await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode });
    await h.call("ana", "ApproveSeat", { factionId: south, gameId });
    const stored = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    expect(stored?.record.orders[south]?.revision).toBe(0);
  });
});

describe("records this code cannot play", () => {
  it("tells a stranger nothing of it: unknown-game, even when this server cannot play the game", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const gone = { ...h.deps, scenarios: () => undefined };
    expect(await handle("GetGame", gone, { playerId: people.stranger }, { gameId })).toEqual({
      body: { code: "unknown-game" },
      status: 404
    });
    const moved = { ...h.deps, scenarios: () => ({ scenario, version: "other" }) };
    expect(
      await handle(
        "StopSeat",
        moved,
        { playerId: people.stranger },
        { factionId: republic, gameId, revision: 0, turnNumber: 1 }
      )
    ).toEqual({ body: { code: "unknown-game" }, status: 404 });
  });

  it("answers version-mismatch for a scenario it no longer has or whose data changed, and still lists the game", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const moved = { ...h.deps, scenarios: () => ({ scenario, version: "other" }) };
    expect(
      await handle(
        "StopSeat",
        moved,
        { playerId: people.ana },
        { factionId: republic, gameId, revision: 0, turnNumber: 1 }
      )
    ).toEqual({ body: { code: "version-mismatch" }, status: 409 });
    const gone = { ...h.deps, scenarios: () => undefined };
    expect(await handle("GetTurn", gone, { playerId: people.ana }, { gameId, turnNumber: 1 })).toEqual({
      body: { code: "version-mismatch" },
      status: 409
    });
    expect(await handle("ListGames", gone, { playerId: people.ana }, {})).toMatchObject({
      body: { games: [] },
      status: 200
    });
  });
});

describe("edges of the views", () => {
  it("pages a long list of games", async () => {
    const h = harness();
    for (let index = 0; index < 26; index += 1) {
      h.clock.now += 1000;
      await lobby(h);
    }
    const first = bodyOf(await h.call("ana", "ListGames"));
    expect(first["games"]).toHaveLength(25);
    const second = bodyOf(await h.call("ana", "ListGames", { nextToken: first["nextToken"] }));
    expect(second["games"]).toHaveLength(1);
    expect(second["nextToken"]).toBeUndefined();
  }, 60_000);

  it("fails a game it cannot start without leaking why when the entropy is short", async () => {
    const h = harness();
    const short = { ...h.deps, entropy: () => Promise.resolve(new Uint8Array(3)) };
    expect(
      await handle("CreateGame", short, { playerId: people.ana }, { scenarioId: scenario.id, timerMinutes: 0 })
    ).toEqual({ body: { code: "internal" }, status: 500 });
  });

  it("is not fooled by an id that is also a property of every object", async () => {
    const h = harness();
    const { gameId } = await started(h);
    for (const factionId of ["toString", "__proto__", "constructor"]) {
      expect(bodyOf(await h.call("ana", "StopSeat", { factionId, gameId, revision: 0, turnNumber: 1 }))).toEqual({
        code: "not-your-seat"
      });
      expect(bodyOf(await h.call("ana", "StartSeat", { factionId, gameId, turnNumber: 1 }))).toEqual({
        code: "malformed"
      });
    }
    const open = await lobby(h);
    for (const factionId of ["toString", "__proto__"])
      expect(bodyOf(await h.call("ana", "AssociateSeat", { factionId, gameId: open.gameId }))).toEqual({
        code: "unknown-seat"
      });
  });

  it("resumes with clocks running together when people joined while it was paused", async () => {
    const h = harness();
    const solo = await lobby(h, 10);
    await h.call("ana", "StartGame", { gameId: solo.gameId });
    await h.call("ana", "StopGame", { gameId: solo.gameId });
    await h.call("bea", "RequestSeat", { factionId: south, gameId: solo.gameId, inviteCode: solo.inviteCode });
    await h.call("ana", "ApproveSeat", { factionId: south, gameId: solo.gameId });
    h.clock.now += 5000;
    const resumed = bodyOf(await h.call("ana", "StartGame", { gameId: solo.gameId }))["game"];
    expect(resumed.status).toBe("PLAYING");
    expect(resumed.deadline).toBeGreaterThan(h.clock.now);
  });

  it("gives a person with several seats the public view unless they say which", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    await h.call("bea", "AssociateSeat", { factionId: south, gameId });
    await readyGuests(h, gameId, ["bea"]);
    await h.call("ana", "StartGame", { gameId });
    expect(bodyOf(await h.call("bea", "GetTurn", { gameId, turnNumber: 1 }))["turn"].orders).toBeUndefined();
    expect(bodyOf(await h.call("bea", "GetTurn", { factionId: south, gameId, turnNumber: 1 }))["turn"].orders).toEqual({
      orders: [],
      revision: 0
    });
    expect(bodyOf(await h.call("bea", "ListTurns", { factionId: south, gameId }))["turns"]).toEqual([]);
  });

  it("shows the host with no seat what is public, and an older turn without its report", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    await h.call("ana", "DisassociateSeat", { factionId: republic, gameId });
    await h.call("ana", "StartGame", { gameId });
    expect(bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 1 }))["turn"].orders).toBeUndefined();
    const solo = await lobby(h);
    await h.call("ana", "StartGame", { gameId: solo.gameId });
    for (const turn of [1, 2, 3])
      await h.call("ana", "StopSeat", { factionId: republic, gameId: solo.gameId, revision: 0, turnNumber: turn });
    const old = bodyOf(await h.call("ana", "GetTurn", { gameId: solo.gameId, turnNumber: 1 }))["turn"];
    expect(old.report).toBeUndefined();
    expect(old.outcomes).toBeDefined();
    expect(
      bodyOf(await h.call("ana", "GetTurn", { gameId: solo.gameId, turnNumber: 3 }))["turn"].report.turnNumber
    ).toBe(3);
  });

  it("says wrong-turn when the store has lost a turn it should hold", async () => {
    const h = harness();
    const solo = await lobby(h);
    await h.call("ana", "StartGame", { gameId: solo.gameId });
    await h.call("ana", "StopSeat", { factionId: republic, gameId: solo.gameId, revision: 0, turnNumber: 1 });
    const lossy = { ...h.deps, store: { ...h.deps.store, loadTurn: () => Promise.resolve(undefined) } as GameStore };
    expect(await handle("GetTurn", lossy, { playerId: people.ana }, { gameId: solo.gameId, turnNumber: 1 })).toEqual({
      body: { code: "wrong-turn" },
      status: 409
    });
  });
});

describe("taking over a seat and the deadline", () => {
  const minute = 60_000;

  it("gives the new holder the time left until the stored deadline, not a fresh budget", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h, 10);
    const due = await h.store.getDeadline(gameId as never);
    h.clock.now += 19 * minute;
    await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode });
    expect((await h.call("ana", "ApproveSeat", { factionId: south, gameId })).status).toBe(200);
    const stored = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    const clock = stored?.record.clocks[south];
    expect(clock?.runningSince).toBe(h.clock.now);
    expect((clock?.runningSince ?? 0) + (clock?.budgetMs ?? 0) - (clock?.spentMs ?? 0)).toBe(due?.at);
    // Nobody's turn was extended.
    expect(await h.store.getDeadline(gameId as never)).toEqual(due);
  });

  it("refuses after the deadline has passed, and once everyone has ended", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h, 10);
    await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode });
    h.clock.now += 20 * minute;
    expect(bodyOf(await h.call("ana", "ApproveSeat", { factionId: south, gameId }))).toEqual({
      code: "deadline-passed"
    });
    // The host may still decline.
    expect((await h.call("ana", "ApproveSeat", { approve: false, factionId: south, gameId })).status).toBe(200);
    const again = harness();
    const game = await started(again, 0);
    await again.call("cara", "RequestSeat", { factionId: south, gameId: game.gameId, inviteCode: game.inviteCode });
    const idle = { ...again.deps, startJob: () => Promise.resolve() };
    await handle(
      "StopSeat",
      idle,
      { playerId: people.ana },
      { factionId: republic, gameId: game.gameId, revision: 0, turnNumber: 1 }
    );
    await handle(
      "StopSeat",
      idle,
      { playerId: people.bea },
      { factionId: north, gameId: game.gameId, revision: 0, turnNumber: 1 }
    );
    expect(bodyOf(await again.call("ana", "ApproveSeat", { factionId: south, gameId: game.gameId }))).toEqual({
      code: "turn-ended"
    });
  });
});
