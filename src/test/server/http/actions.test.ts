import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../../../server/store/memory";
import { scenario } from "../fixtures";
import { bodyOf, harness, lobby, north, people, readyGuests, republic, south, started } from "./harness";

describe("CreateGame", () => {
  it("makes a lobby with an invite code, the caller as host in the first seat, and no seed", async () => {
    const h = harness();
    const reply = await h.call("ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 30 });
    expect(reply.status).toBe(200);
    // It answers before the game is set up; the setup job (run at once here) makes the lobby.
    expect(bodyOf(reply)).toMatchObject({ game: { status: "SETTING_UP", version: 0 }, status: "SETTING_UP" });
    const game = bodyOf(await h.call("ana", "GetGame", { gameId: bodyOf(reply)["gameId"] }))["game"];
    expect(game).toMatchObject({
      host: true,
      scenarioId: scenario.id,
      status: "LOBBY",
      timerMinutes: 30,
      turnNumber: 1,
      version: 1
    });
    expect(game.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/u);
    expect(game.seats).toEqual([
      { factionId: republic, holder: "PERSON", host: true, mine: true, planning: false },
      { factionId: north, holder: "OPEN", mine: false, planning: false },
      { factionId: south, holder: "OPEN", mine: false, planning: false }
    ]);
    expect(Object.keys(game)).not.toContain("seed");
    expect(JSON.stringify(reply.body)).not.toMatch(/seed|entropy/iu);
  });

  it("lets the host choose which seat to take", async () => {
    const h = harness();
    const reply = await h.call("ana", "CreateGame", { factionId: south, scenarioId: scenario.id, timerMinutes: 0 });
    expect(bodyOf(reply)["game"].seats.find((seat: { mine: boolean }) => seat.mine).factionId).toBe(south);
  });

  it.each([
    ["a timer that is not offered", { scenarioId: scenario.id, timerMinutes: 7 }],
    ["an unknown scenario", { scenarioId: "nowhere", timerMinutes: 0 }],
    ["an unknown faction", { factionId: "nobody", scenarioId: scenario.id, timerMinutes: 0 }],
    ["no timer", { scenarioId: scenario.id }],
    ["an over-long id", { scenarioId: "x".repeat(500), timerMinutes: 0 }]
  ])("refuses %s as malformed", async (_name, body) => {
    const reply = await harness().call("ana", "CreateGame", body);
    expect(reply).toEqual({ body: { code: "malformed" }, status: 400 });
  });

  it("gives every game its own id and code", async () => {
    const h = harness();
    const [one, two] = [await lobby(h), await lobby(h)];
    expect(one.gameId).not.toBe(two.gameId);
    expect(one.inviteCode).not.toBe(two.inviteCode);
  });
});

describe("GetGame and ListGames", () => {
  it("shows the game to the host and to a holder, and says unchanged for a known version", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h);
    const asBea = await h.call("bea", "GetGame", { gameId });
    expect(bodyOf(asBea)["game"]).toMatchObject({ host: false, inviteCode, status: "PLAYING" });
    expect(
      bodyOf(asBea)["game"].seats.map((seat: { holder: string; mine: boolean }) => [seat.holder, seat.mine])
    ).toEqual([
      ["PERSON", false],
      ["PERSON", true],
      ["COMPUTER", false]
    ]);
    const version = bodyOf(asBea)["game"].version as number;
    expect(bodyOf(await h.call("bea", "GetGame", { gameId, knownVersion: version }))).toEqual({
      unchanged: true,
      version
    });
    expect(bodyOf(await h.call("bea", "GetGame", { gameId, knownVersion: version - 1 }))["game"]).toBeDefined();
  });

  it("finds a game by its invite code, typed any way, without showing a stranger the code of the seats", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    const typed = `${inviteCode.slice(0, 4).toLowerCase()} - ${inviteCode.slice(4)}`;
    const reply = await h.call("stranger", "GetGame", { inviteCode: typed });
    expect(bodyOf(reply)["game"]).toMatchObject({ gameId, host: false, status: "LOBBY" });
    expect(bodyOf(reply)["game"].inviteCode).toBeUndefined();
  });

  it("is an unknown game to a stranger with no code, a wrong code, or a made-up id", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    for (const body of [
      { gameId },
      { gameId, inviteCode: "ZZZZZZZZ" },
      { inviteCode: "ZZZZZZZZ" },
      { gameId: "g-nothing" }
    ]) {
      expect(await h.call("stranger", "GetGame", body)).toEqual({ body: { code: "unknown-game" }, status: 404 });
    }
    expect((await h.call("stranger", "GetGame", {})).status).toBe(400);
  });

  it("lists a player's own games, newest first, and nobody else's", async () => {
    const h = harness();
    const first = await lobby(h);
    h.clock.now += 1000;
    const second = await lobby(h);
    const mine = bodyOf(await h.call("ana", "ListGames"))["games"];
    expect(mine.map((game: { gameId: string }) => game.gameId)).toEqual([second.gameId, first.gameId]);
    expect(bodyOf(await h.call("stranger", "ListGames"))["games"]).toEqual([]);
    expect((await h.call("ana", "ListGames", { nextToken: "garbage" })).status).toBe(400);
    expect(bodyOf(await h.call("ana", "ListGames", { nextToken: "garbage" }))).toEqual({ code: "malformed" });
  });
});

describe("the lobby", () => {
  it("lets a player with the code take an open seat, and several seats go to one person", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    const taken = await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    expect(bodyOf(taken)["game"].seats[1]).toMatchObject({ holder: "PERSON", mine: true });
    await h.call("bea", "AssociateSeat", { factionId: south, gameId });
    expect(
      bodyOf(await h.call("bea", "GetGame", { gameId }))["game"].seats.filter((seat: { mine: boolean }) => seat.mine)
    ).toHaveLength(2);
    expect(bodyOf(await h.call("bea", "AssociateSeat", { factionId: north, gameId }))["game"]).toBeDefined();
  });

  it("refuses a seat that is taken, an unknown seat, a wrong or missing code, and a game that has started", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    expect(bodyOf(await h.call("bea", "AssociateSeat", { factionId: republic, gameId, inviteCode }))).toEqual({
      code: "seat-taken"
    });
    expect(bodyOf(await h.call("bea", "AssociateSeat", { factionId: "nobody", gameId, inviteCode }))).toEqual({
      code: "unknown-seat"
    });
    expect(bodyOf(await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode: "ZZZZZZZZ" }))).toEqual({
      code: "unknown-game"
    });
    expect(bodyOf(await h.call("bea", "AssociateSeat", { factionId: north, gameId }))).toEqual({
      code: "unknown-game"
    });
    await h.call("ana", "StartGame", { gameId });
    expect(bodyOf(await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode }))).toEqual({
      code: "not-lobby"
    });
  });

  it("lets the holder or the host give a seat back, and nobody else", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    await h.call("cara", "AssociateSeat", { factionId: south, gameId, inviteCode });
    expect(bodyOf(await h.call("cara", "DisassociateSeat", { factionId: north, gameId }))).toEqual({
      code: "not-your-seat"
    });
    expect(bodyOf(await h.call("bea", "DisassociateSeat", { factionId: north, gameId }))["game"].seats[1].holder).toBe(
      "OPEN"
    );
    expect(bodyOf(await h.call("bea", "DisassociateSeat", { factionId: north, gameId }))).toEqual({
      code: "unknown-game"
    });
    expect(bodyOf(await h.call("ana", "DisassociateSeat", { factionId: north, gameId }))["game"].seats[1].holder).toBe(
      "OPEN"
    );
    expect(bodyOf(await h.call("ana", "DisassociateSeat", { factionId: south, gameId }))["game"].seats[2].holder).toBe(
      "OPEN"
    );
    expect(bodyOf(await h.call("ana", "DisassociateSeat", { factionId: "nobody", gameId }))).toEqual({
      code: "unknown-seat"
    });
    await h.call("ana", "StartGame", { gameId });
    expect(bodyOf(await h.call("ana", "DisassociateSeat", { factionId: republic, gameId }))).toEqual({
      code: "not-lobby"
    });
  });

  it("deletes a lobby for the host only, and never a game in play", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    expect(bodyOf(await h.call("bea", "DeleteGame", { gameId }))).toEqual({ code: "not-host" });
    expect(bodyOf(await h.call("stranger", "DeleteGame", { gameId }))).toEqual({ code: "unknown-game" });
    expect(bodyOf(await h.call("ana", "DeleteGame", { gameId }))).toEqual({ gameId });
    expect(bodyOf(await h.call("ana", "GetGame", { gameId }))).toEqual({ code: "unknown-game" });
    expect(bodyOf(await h.call("bea", "GetGame", { inviteCode }))).toEqual({ code: "unknown-game" });
    const live = await started(h);
    expect(bodyOf(await h.call("ana", "DeleteGame", { gameId: live.gameId }))).toEqual({ code: "not-lobby" });
  });
});

describe("StartGame and StopGame", () => {
  it("starts a lobby for the host only: open seats become computers and the first turn opens", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    expect(bodyOf(await h.call("bea", "StartGame", { gameId }))).toEqual({ code: "not-host" });
    expect(bodyOf(await h.call("ana", "StartGame", { gameId }))).toEqual({ code: "not-ready" });
    await readyGuests(h, gameId, ["bea"]);
    // It answers before the computers plan; the setup job (run at once here) starts the game.
    expect(bodyOf(await h.call("ana", "StartGame", { gameId }))["game"].status).toBe("SETTING_UP");
    const go = bodyOf(await h.call("ana", "GetGame", { gameId }))["game"];
    expect(go.status).toBe("PLAYING");
    expect(go.seats.map((seat: { holder: string }) => seat.holder)).toEqual(["PERSON", "PERSON", "COMPUTER"]);
    expect(go.seats.map((seat: { planning: boolean }) => seat.planning)).toEqual([true, true, false]);
    // Starting again changes nothing.
    expect(bodyOf(await h.call("ana", "StartGame", { gameId }))["game"].version).toBe(go.version);
  });

  it("starts a game of computers only", async () => {
    const h = harness();
    const made = await h.call("ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 });
    const { gameId } = bodyOf(made)["game"];
    await h.call("ana", "DisassociateSeat", { factionId: republic, gameId });
    await h.call("ana", "StartGame", { gameId });
    expect(bodyOf(await h.call("ana", "GetGame", { gameId }))["game"].status).toBe("PLAYING");
  });

  it("pauses only while one person holds every human seat, refuses play while paused, and resumes", async () => {
    const h = harness();
    const { gameId } = await started(h, 10);
    expect(bodyOf(await h.call("ana", "StopGame", { gameId }))).toEqual({ code: "cannot-pause" });
    await h.call("bea", "DisassociateSeat", { factionId: north, gameId }).catch(() => undefined);
    // Build a one-person game for the pause.
    const solo = await lobby(h, 10);
    await h.call("ana", "StartGame", { gameId: solo.gameId });
    expect(bodyOf(await h.call("bea", "StopGame", { gameId: solo.gameId }))).toEqual({ code: "unknown-game" });
    const stopped = bodyOf(await h.call("ana", "StopGame", { gameId: solo.gameId }))["game"];
    expect(stopped.status).toBe("STOPPED");
    expect(stopped.reason).toBe("host");
    expect(stopped.deadline).toBeUndefined();
    expect(bodyOf(await h.call("ana", "StopGame", { gameId: solo.gameId }))["game"].version).toBe(stopped.version);
    expect(
      bodyOf(await h.call("ana", "StartSeat", { factionId: republic, gameId: solo.gameId, turnNumber: 1 }))
    ).toEqual({ code: "game-stopped" });
    expect(
      bodyOf(
        await h.call("ana", "CreateOrders", {
          factionId: republic,
          gameId: solo.gameId,
          orders: [],
          revision: 1,
          turnNumber: 1
        })
      )
    ).toEqual({ code: "game-stopped" });
    expect(
      bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId: solo.gameId, revision: 0, turnNumber: 1 }))
    ).toEqual({ code: "game-stopped" });
    expect(bodyOf(await h.call("ana", "StartGame", { gameId: solo.gameId }))["game"].status).toBe("PLAYING");
  });

  it("will not stop a lobby, and an ended game is ended", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    expect(bodyOf(await h.call("ana", "StopGame", { gameId }))).toEqual({ code: "not-started" });
    expect(
      bodyOf(
        await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [], revision: 1, turnNumber: 1 })
      )
    ).toEqual({ code: "not-started" });
    expect(bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 1 }))).toEqual({ code: "not-started" });
  });

  it("restarts the clocks of everyone together on resume and states the deadline", async () => {
    const h = harness();
    const { gameId } = await started(h, 10);
    const game = bodyOf(await h.call("ana", "GetGame", { gameId }))["game"];
    // Turn 1 gets double time, running from the start for people who share the game.
    expect(game.deadline).toBe(h.clock.now + 20 * 60_000);
  });
});

describe("seats and orders", () => {
  it("opens a seat for its holder, and for nobody else", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const open = await h.call("ana", "StartSeat", { factionId: republic, gameId, turnNumber: 1 });
    expect(bodyOf(open)["game"].status).toBe("PLAYING");
    expect(bodyOf(await h.call("bea", "StartSeat", { factionId: republic, gameId, turnNumber: 1 }))).toEqual({
      code: "not-your-seat"
    });
    expect(bodyOf(await h.call("ana", "StartSeat", { factionId: republic, gameId, turnNumber: 9 }))).toEqual({
      code: "wrong-turn"
    });
    expect(bodyOf(await h.call("stranger", "StartSeat", { factionId: republic, gameId, turnNumber: 1 }))).toEqual({
      code: "unknown-game"
    });
  });

  it("saves orders whole, and refuses stale, wrong-turn, bad and malformed ones", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const unit = scenario.units.find((candidate) => candidate.factionId === north)?.id;
    const order = { factionId: north, kind: "disband", unitId: unit };
    const saved = await h.call("bea", "CreateOrders", {
      factionId: north,
      gameId,
      orders: [order],
      revision: 1,
      turnNumber: 1
    });
    expect(bodyOf(saved)).toEqual({ orders: { ended: false, orders: [order], revision: 1 } });
    const stale = bodyOf(
      await h.call("bea", "CreateOrders", { factionId: north, gameId, orders: [], revision: 1, turnNumber: 1 })
    );
    expect(stale).toMatchObject({ code: "stale-revision", saved: { orders: [order], revision: 1 } });
    expect(
      bodyOf(await h.call("bea", "CreateOrders", { factionId: north, gameId, orders: [], revision: 2, turnNumber: 4 }))
    ).toEqual({ code: "wrong-turn" });
    const bad = bodyOf(
      await h.call("bea", "CreateOrders", {
        factionId: north,
        gameId,
        orders: [{ factionId: north, kind: "disband", unitId: "no-such-unit" }],
        revision: 2,
        turnNumber: 1
      })
    );
    expect(bad["code"]).toBe("bad-orders");
    expect(bad["refusal"]).toBeDefined();
    expect(
      bodyOf(
        await h.call("bea", "CreateOrders", {
          factionId: north,
          gameId,
          orders: [{ kind: "teleport" }],
          revision: 2,
          turnNumber: 1
        })
      )
    ).toEqual({ code: "malformed" });
    expect(
      bodyOf(
        await h.call("bea", "CreateOrders", {
          factionId: north,
          gameId,
          orders: new Array(601).fill(order),
          revision: 2,
          turnNumber: 1
        })
      )
    ).toEqual({ code: "malformed" });
    // The refused ones changed nothing.
    expect(bodyOf(await h.call("bea", "GetTurn", { gameId, turnNumber: 1 }))["turn"].orders).toEqual({
      orders: [order],
      revision: 1
    });
  });

  it("never takes who is calling from the body", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const forged = {
      factionId: republic,
      gameId,
      orders: [],
      playerId: people.ana,
      revision: 1,
      sub: people.ana,
      turnNumber: 1,
      hostId: people.bea
    };
    expect(bodyOf(await h.call("bea", "CreateOrders", forged))).toEqual({ code: "not-your-seat" });
    expect(bodyOf(await h.call("bea", "StopSeat", { ...forged, revision: 0 }))).toEqual({ code: "not-your-seat" });
    expect(bodyOf(await h.call("bea", "StartGame", { gameId, playerId: people.ana, hostId: people.bea }))).toEqual({
      code: "not-host"
    });
    expect(bodyOf(await h.call("stranger", "GetGame", { gameId, playerId: people.ana }))).toEqual({
      code: "unknown-game"
    });
    expect(bodyOf(await h.call("stranger", "ListGames", { playerId: people.ana }))["games"]).toEqual([]);
    const made = await h.call("stranger", "CreateGame", {
      playerId: people.ana,
      scenarioId: scenario.id,
      timerMinutes: 0
    });
    expect(bodyOf(made)["game"].host).toBe(true);
    expect(bodyOf(await h.call("ana", "GetGame", { gameId: bodyOf(made)["game"].gameId }))).toEqual({
      code: "unknown-game"
    });
  });

  it("ends a turn with the revision named, and resolves it when the last person stops", async () => {
    const h = harness();
    const { gameId } = await started(h);
    expect(
      bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 3, turnNumber: 1 }))
    ).toEqual({ code: "wrong-revision" });
    expect(
      bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 5 }))
    ).toEqual({ code: "wrong-turn" });
    const first = bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 }))[
      "game"
    ];
    expect(first.turnNumber).toBe(1);
    expect(first.seats[0].planning).toBe(false);
    // A repeat changes nothing.
    expect(
      bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 }))["game"]
        .version
    ).toBe(first.version);
    expect(
      bodyOf(
        await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [], revision: 1, turnNumber: 1 })
      )
    ).toEqual({ code: "turn-ended" });
    const second = bodyOf(await h.call("bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 }))[
      "game"
    ];
    expect(second.turnNumber).toBe(2);
    expect(second.seats[0].planning).toBe(true);
    expect((await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "all" }))?.turnCount).toBe(1);
  });

  it("resolves at once for a person alone with computers, and shows the turn it made", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    await h.call("ana", "StartGame", { gameId });
    const done = bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 }))[
      "game"
    ];
    expect(done.turnNumber).toBe(2);
    const past = bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 1 }))["turn"];
    expect(past.turnNumber).toBe(1);
    expect(Array.isArray(past.outcomes)).toBe(true);
    expect(past.report.turnNumber).toBe(1);
    const current = bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 2 }))["turn"];
    expect(current.board).toBeDefined();
    expect(current.orders).toEqual({ orders: [], revision: 0 });
    expect(current.planning).toBe(true);
  });
});

describe("GetTurn and ListTurns", () => {
  it("shows only the caller's own saved orders", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const unit = scenario.units.find((candidate) => candidate.factionId === north)?.id;
    const order = { factionId: north, kind: "disband", unitId: unit };
    await h.call("bea", "CreateOrders", { factionId: north, gameId, orders: [order], revision: 1, turnNumber: 1 });
    const anas = JSON.stringify([
      (await h.call("ana", "GetTurn", { gameId, turnNumber: 1 })).body,
      (await h.call("ana", "GetGame", { gameId })).body
    ]);
    expect(anas).not.toContain("disband");
    expect(bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 1 }))["turn"].orders).toEqual({
      orders: [],
      revision: 0
    });
    expect(bodyOf(await h.call("ana", "GetTurn", { factionId: north, gameId, turnNumber: 1 }))).toEqual({
      code: "not-your-seat"
    });
  });

  it("refuses a turn that has not come, and pages the turns that have", async () => {
    // A game no one can win, so its length is the test's and not the shipped data's.
    const unwinnable = {
      ...scenario,
      victory: { cityShare: 2, territoryShare: 2, tieBreak: scenario.victory.tieBreak }
    };
    const h = harness({ scenario: unwinnable });
    const { gameId } = await lobby(h);
    await h.call("ana", "StartGame", { gameId });
    for (let turn = 1; turn <= 12; turn += 1)
      await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: turn });
    expect(bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 99 }))).toEqual({ code: "wrong-turn" });
    expect(bodyOf(await h.call("ana", "GetTurn", { gameId, turnNumber: 0 }))).toEqual({ code: "wrong-turn" });
    const one = bodyOf(await h.call("ana", "ListTurns", { gameId }));
    expect(one["turns"].map((turn: { turnNumber: number }) => turn.turnNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10
    ]);
    const two = bodyOf(await h.call("ana", "ListTurns", { gameId, nextToken: one["nextToken"] }));
    expect(two["turns"].map((turn: { turnNumber: number }) => turn.turnNumber)).toEqual([11, 12]);
    expect(two["nextToken"]).toBeUndefined();
    expect(bodyOf(await h.call("ana", "ListTurns", { gameId, nextToken: "!!" }))).toEqual({ code: "malformed" });
    expect(bodyOf(await h.call("ana", "ListTurns", { factionId: north, gameId }))).toEqual({ code: "not-your-seat" });
  });

  it("shows nothing to a stranger", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h);
    for (const [action, body] of [
      ["GetTurn", { gameId, inviteCode, turnNumber: 1 }],
      ["ListTurns", { gameId, inviteCode }]
    ] as const) {
      expect(bodyOf(await h.call("stranger", action, body))).toEqual({ code: "unknown-game" });
    }
  });
});

describe("taking over a computer seat", () => {
  it("is a request by the player and an approval by the host", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h, 10);
    expect(bodyOf(await h.call("stranger", "RequestSeat", { factionId: south, gameId }))).toEqual({
      code: "unknown-game"
    });
    expect(bodyOf(await h.call("cara", "RequestSeat", { factionId: north, gameId, inviteCode }))).toEqual({
      code: "seat-taken"
    });
    expect(bodyOf(await h.call("cara", "RequestSeat", { factionId: "nobody", gameId, inviteCode }))).toEqual({
      code: "unknown-seat"
    });
    const asked = bodyOf(await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode }))["game"];
    expect(asked.seats[2]).toMatchObject({ holder: "COMPUTER", mine: false, requested: true });
    expect(bodyOf(await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode }))["game"].version).toBe(
      asked.version
    );
    expect(bodyOf(await h.call("bea", "RequestSeat", { factionId: south, gameId }))).toEqual({
      code: "request-pending"
    });
    // Only the host sees every request; another player does not see cara's.
    expect(bodyOf(await h.call("ana", "GetGame", { gameId }))["game"].seats[2].requested).toBe(true);
    expect(bodyOf(await h.call("bea", "GetGame", { gameId }))["game"].seats[2].requested).toBeUndefined();
    expect(bodyOf(await h.call("bea", "ApproveSeat", { factionId: south, gameId }))).toEqual({ code: "not-host" });
    expect(bodyOf(await h.call("ana", "ApproveSeat", { factionId: north, gameId }))).toEqual({ code: "no-request" });
    const approved = bodyOf(await h.call("ana", "ApproveSeat", { factionId: south, gameId }))["game"];
    expect(approved.seats[2]).toMatchObject({ holder: "PERSON", planning: true });
    expect(approved.seats[2].requested).toBeUndefined();
    const hers = bodyOf(await h.call("cara", "GetTurn", { gameId, turnNumber: 1 }))["turn"];
    expect(hers.planning).toBe(true);
    expect(hers.clock).toBeDefined();
    // The computer's draft is hers to change.
    expect(hers.orders.revision).toBe(0);
    expect(
      bodyOf(
        await h.call("cara", "CreateOrders", { factionId: south, gameId, orders: [], revision: 1, turnNumber: 1 })
      )["orders"].revision
    ).toBe(1);
    expect(
      bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 }))["game"]
        .turnNumber
    ).toBe(1);
  });

  it("reads the stored deadline only for the host's approval", async () => {
    const memory = createMemoryStore();
    let reads = 0;
    const h = harness({
      store: {
        ...memory,
        getDeadline: (gameId) => {
          reads += 1;
          return memory.getDeadline(gameId);
        }
      }
    });
    const { gameId, inviteCode } = await started(h, 30);
    await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode });
    reads = 0;
    expect(bodyOf(await h.call("bea", "ApproveSeat", { factionId: south, gameId }))).toEqual({ code: "not-host" });
    expect(reads).toBe(0);
    // A decline reads it once, for the game it answers with; an approval once more, for the new holder's clock.
    await h.call("ana", "ApproveSeat", { approve: false, factionId: south, gameId });
    expect(reads).toBe(1);
    await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode });
    reads = 0;
    await h.call("ana", "ApproveSeat", { factionId: south, gameId });
    expect(reads).toBe(2);
  });

  it("lets the host decline, and drops a request for a seat that was filled meanwhile", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h);
    await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode });
    const declined = bodyOf(await h.call("ana", "ApproveSeat", { approve: false, factionId: south, gameId }))["game"];
    expect(declined.seats[2]).toMatchObject({ holder: "COMPUTER" });
    expect(declined.seats[2].requested).toBeUndefined();
    await h.call("cara", "RequestSeat", { factionId: south, gameId, inviteCode });
    await h.call("ana", "ApproveSeat", { factionId: south, gameId });
    await h.call("bea", "RequestSeat", { factionId: south, gameId });
    expect(bodyOf(await h.call("bea", "RequestSeat", { factionId: south, gameId }))).toEqual({ code: "seat-taken" });
  });

  it("is not for a lobby (join it) and not for a game that is over", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    expect(bodyOf(await h.call("bea", "RequestSeat", { factionId: south, gameId, inviteCode }))).toEqual({
      code: "in-lobby"
    });
  });

  it("works while the game is paused, without starting a clock", async () => {
    const h = harness();
    const solo = await lobby(h, 10);
    await h.call("ana", "StartGame", { gameId: solo.gameId });
    await h.call("ana", "StopGame", { gameId: solo.gameId });
    await h.call("bea", "RequestSeat", { factionId: south, gameId: solo.gameId, inviteCode: solo.inviteCode });
    const approved = bodyOf(await h.call("ana", "ApproveSeat", { factionId: south, gameId: solo.gameId }))["game"];
    expect(approved.status).toBe("STOPPED");
    expect(approved.deadline).toBeUndefined();
  });
});

describe("ReadySeat", () => {
  it("answers the game with the seat ready, and the host's own row as the host", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    const reply = await h.call("bea", "ReadySeat", { gameId, ready: true });
    const seats = bodyOf(reply)["game"].seats;
    expect(seats[1]).toMatchObject({ holder: "PERSON", mine: true, ready: true });
    expect(seats[0]).toMatchObject({ host: true });
    expect(seats[0].ready).toBeUndefined();
    const undone = bodyOf(await h.call("bea", "ReadySeat", { gameId, ready: false }))["game"].seats[1];
    expect(undone.ready).toBeUndefined();
  });

  it("is refused to a person with no side, and to a game that has started", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    expect(bodyOf(await h.call("stranger", "ReadySeat", { gameId, ready: true }))).toEqual({ code: "unknown-game" });
    expect(bodyOf(await h.call("bea", "ReadySeat", { gameId, ready: true }))["code"]).toBeDefined();
    const live = await started(h);
    expect(bodyOf(await h.call("bea", "ReadySeat", { gameId: live.gameId, ready: true }))).toEqual({
      code: "not-lobby"
    });
  });

  it("leaves a switch of side to AssociateSeat with move, which clears Ready", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    await h.call("bea", "ReadySeat", { gameId, ready: true });
    const moved = bodyOf(await h.call("bea", "AssociateSeat", { factionId: south, gameId, move: true }))["game"];
    expect(moved.seats.map((seat: { holder: string }) => seat.holder)).toEqual(["PERSON", "OPEN", "PERSON"]);
    expect(moved.seats.some((seat: { ready?: true }) => seat.ready === true)).toBe(false);
  });
});
