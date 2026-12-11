import { beforeAll, describe, expect, it } from "vitest";
import { actionNames, cast, codeOf, expectShape, type Player, type Reply } from "../support/driver";
import { expectRefusal, openLobby, spain, startTable, turnOf, playTurn, type Table } from "../support/game";
import { findOrders } from "../support/orders";
import { scanForLeaks, scanForMarkers } from "../support/leaks";
import { currentTurnReply, gameReply, gamesReply, turnsReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/**
 * Who may see what. Beside the checks here, EVERY reply of every suite is scanned for dice bytes,
 * entropy and seed-like keys (support/recorder.ts), and the strict schemas fail on any new key.
 */
const target = currentTarget();
const text = (value: unknown): string => JSON.stringify(value);

describe.skipIf(target.capabilities.maxActors < 3)("privacy", () => {
  let ana: Player;
  let bea: Player;
  let dan: Player;
  let live: Table;
  const unknownGame = "g-000000000000000000000000";

  beforeAll(async () => {
    [ana, bea, dan] = cast(target, "privacy", ["ana", "bea", "dan"]) as [Player, Player, Player];
    live = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
  }, 60_000);

  it("the leak scanner finds what it is looking for (a control for every other test here)", () => {
    expect(scanForLeaks({ turn: { entropy: "00" } })).toHaveLength(1);
    expect(scanForLeaks({ a: { seed: 1 }, b: [{ nonce: 2 }] })).toHaveLength(2);
    expect(scanForLeaks({ x: Array.from({ length: 32 }, (_, index) => index * 7) })).toHaveLength(1);
    expect(scanForLeaks({ x: "ab".repeat(32) })).toHaveLength(1);
    expect(scanForLeaks({ x: Buffer.alloc(32, 9).toString("base64") })).toHaveLength(1);
    // The id salt and the id counters, and marker strings a suite plants (a secret clause's amount, attached orders).
    expect(scanForLeaks({ diplomacy: { salt: "ab12" } })).toHaveLength(1);
    expect(scanForLeaks({ diplomacy: { next: { republic: 3 } } })).toHaveLength(1);
    expect(scanForLeaks({ diplomacy: { drafts: [], next: {}, treaties: [] } })).toEqual([]);
    expect(
      scanForMarkers({ drafts: [{ clauses: [{ amount: 17, secret: true }] }] }, ['"amount":17', '"secret":true'])
    ).toHaveLength(2);
    expect(scanForMarkers("a reply with nothing in it", ["MARKER-7f3a"])).toEqual([]);
    expect(
      scanForLeaks({
        gameId: "g-0123456789abcdef01234567",
        ready: ["south"],
        roll: 13,
        units: { "rep-wad-ras-1": { strength: 550 } },
        list: [1, 2, 3]
      })
    ).toEqual([]);
  });

  it("never sends one seat another's saved orders while the turn is open", async () => {
    // bea saves real orders; they must be in nobody's reply but hers.
    const found = await findOrders(bea, live.gameId, "north", 1, spain);
    expect(found.orders.length).toBeGreaterThan(0);
    const secret = found.orders.map(text);
    const everything: Reply[] = [
      await ana.getTurn({ factionId: "republic", gameId: live.gameId, turnNumber: 1 }),
      await ana.getTurn({ gameId: live.gameId, turnNumber: 1 }),
      await ana.getGame({ gameId: live.gameId }),
      await ana.listGames(),
      await ana.listTurns({ gameId: live.gameId }),
      await ana.startSeat({ factionId: "republic", gameId: live.gameId, turnNumber: 1 }),
      await ana.createOrders({ factionId: "republic", gameId: live.gameId, orders: [], revision: 1, turnNumber: 1 }),
      await ana.createOrders({ factionId: "republic", gameId: live.gameId, orders: [], revision: 1, turnNumber: 1 })
    ];
    for (const reply of everything)
      for (const order of secret) expect(text(reply.body), `${reply.action} shows bea's order`).not.toContain(order);
    // Her own view has them.
    expect(
      expectShape(await bea.getTurn({ gameId: live.gameId, turnNumber: 1 }), currentTurnReply).turn.orders?.orders
    ).toEqual(found.orders);
    // ana's view of her own turn holds only her own orders.
    expect(
      expectShape(await ana.getTurn({ gameId: live.gameId, turnNumber: 1 }), currentTurnReply).turn.orders
    ).toEqual({ orders: [], revision: 1 });
  });

  it("shows the seats' planning state but not what they plan", async () => {
    const view = expectShape(await ana.getGame({ gameId: live.gameId }), gameReply).game;
    expect(view.seats.map((seat) => Object.keys(seat).sort())).toEqual(
      view.seats.map((seat) =>
        ["factionId", "holder", "mine", "planning"]
          .concat(seat.requested === true ? ["requested"] : [], seat.host === true ? ["host"] : [])
          .sort()
      )
    );
  });

  it("gives a host with no seat of their own only what is public", async () => {
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expectShape(await ana.disassociateSeat({ factionId: "republic", gameId: lobby.gameId }), gameReply);
    expectShape(await bea.readySeat({ gameId: lobby.gameId, ready: true }), gameReply);
    expectShape(await ana.startGame({ gameId: lobby.gameId }), gameReply);
    await findOrders(bea, lobby.gameId, "north", 1, spain);
    const turn = expectShape(await ana.getTurn({ gameId: lobby.gameId, turnNumber: 1 }), currentTurnReply).turn;
    expect(turn.orders).toBeUndefined();
    expect(turn.clock).toBeUndefined();
    expect(turn.planning).toBe(false);
    expectRefusal(await ana.getTurn({ factionId: "north", gameId: lobby.gameId, turnNumber: 1 }), "not-your-seat");
    expect(expectShape(await ana.getGame({ gameId: lobby.gameId }), gameReply).game).toMatchObject({
      host: true,
      inviteCode: lobby.inviteCode
    });
  });

  it("answers a stranger 'unknown-game' to every action, exactly as it answers for a game that does not exist", async () => {
    const real = live.gameId;
    const bodies = (gameId: string): Record<string, unknown> => ({
      ApproveSeat: { factionId: "south", gameId },
      AssociateSeat: { factionId: "south", gameId },
      CreateOrders: { factionId: "republic", gameId, orders: [], revision: 1, turnNumber: 1 },
      DeleteGame: { gameId },
      DisassociateSeat: { factionId: "republic", gameId },
      GetGame: { gameId },
      GetTurn: { gameId, turnNumber: 1 },
      ListTurns: { gameId },
      ReadySeat: { gameId, ready: true },
      RequestSeat: { factionId: "south", gameId },
      StartGame: { gameId },
      StartSeat: { factionId: "republic", gameId, turnNumber: 1 },
      StopGame: { gameId },
      StopSeat: { factionId: "republic", gameId, revision: 0, turnNumber: 1 }
    });
    const names = actionNames.filter((name) => name !== "CreateGame" && name !== "ListGames");
    expect(Object.keys(bodies(real)).sort()).toEqual([...names].sort());
    for (const name of names) {
      const body = bodies(real)[name];
      const stranger = await dan.call(name, body);
      const nothing = await dan.call(name, bodies(unknownGame)[name]);
      expectRefusal(stranger, "unknown-game", 404);
      expect({ body: stranger.body, status: stranger.status }, `${name}: a stranger can tell this game exists`).toEqual(
        { body: nothing.body, status: nothing.status }
      );
    }
    expect(expectShape(await dan.listGames(), gamesReply).games.map((game) => game.gameId)).not.toContain(real);
  });

  it("cannot be made to act as someone else by what the body says", async () => {
    // Every body here names ana, the host, as the player. The caller is still dan, bea or whoever signed.
    for (const smuggled of [{ playerId: "ana", hostId: "ana", host: true, caller: "ana", sub: "ana" }]) {
      expectRefusal(await dan.call("StartGame", { ...smuggled, gameId: live.gameId }), "unknown-game");
      expectRefusal(await bea.call("StartGame", { ...smuggled, gameId: live.gameId }), "not-host");
      expectRefusal(
        await bea.call("CreateOrders", {
          ...smuggled,
          factionId: "republic",
          gameId: live.gameId,
          orders: [],
          revision: 9,
          turnNumber: 1
        }),
        "not-your-seat"
      );
      expectRefusal(
        await bea.call("StopSeat", {
          ...smuggled,
          factionId: "republic",
          gameId: live.gameId,
          revision: 0,
          turnNumber: 1
        }),
        "not-your-seat"
      );
      expectRefusal(await bea.call("DeleteGame", { ...smuggled, gameId: live.gameId }), "not-host");
    }
  });

  it("shows the invite code to the host and to seat holders, and to nobody else", async () => {
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const code = lobby.inviteCode;
    const seen = async (_player: Player, call: () => Promise<Reply>): Promise<boolean> =>
      text((await call()).body).includes(code);
    expect(await seen(ana, () => ana.getGame({ gameId: lobby.gameId }))).toBe(true);
    expect(await seen(bea, () => bea.getGame({ gameId: lobby.gameId }))).toBe(true);
    expect(await seen(ana, () => ana.listGames())).toBe(true);
    expect(await seen(bea, () => bea.listGames())).toBe(true);
    // A stranger who has the code (or the id) learns the game, never the code from the server.
    expect(await seen(dan, () => dan.getGame({ gameId: lobby.gameId }))).toBe(false);
    expect(await seen(dan, () => dan.getGame({ inviteCode: code.toLowerCase() }))).toBe(false);
    // Taking a seat makes the code theirs to see; giving it up takes that away.
    const joined = await dan.associateSeat({ factionId: "south", gameId: lobby.gameId, inviteCode: code });
    expect(text(joined.body)).toContain(code);
    expectShape(await dan.disassociateSeat({ factionId: "south", gameId: lobby.gameId }), gameReply);
    expect(await seen(dan, () => dan.getGame({ gameId: lobby.gameId }))).toBe(false);
    // A request for a computer seat in a game under way is answered without the code too.
    const asked = await dan.requestSeat({ factionId: "south", gameId: live.gameId, inviteCode: live.inviteCode });
    expect(asked.status).toBe(200);
    expect(text(asked.body)).not.toContain(live.inviteCode);
    expect(codeOf(await dan.listGames())).toBeUndefined();
    await ana.deleteGame({ gameId: lobby.gameId });
  });

  it("carries no dice, entropy or seed in what a played turn sends back, whoever reads it", async () => {
    const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const seats = [
      { factionId: "republic", player: ana },
      { factionId: "north", player: bea }
    ];
    // The server's dice are real, so a side's goal can hold early and end the game (it did after
    // turn 2 once); the reads below work the same on an ended game.
    let played = 0;
    let ended = false;
    for (let turn = 1; turn <= 2 && !ended; turn += 1) {
      await playTurn(game, seats, turn, { mayEnd: true });
      played = turn;
      ended = expectShape(await ana.getGame({ gameId: game.gameId }), gameReply).game.status === "ENDED";
    }
    const replies: Reply[] = [];
    for (const seat of seats) {
      replies.push(
        await seat.player.getTurn({ factionId: seat.factionId, gameId: game.gameId, turnNumber: played + 1 })
      );
      replies.push(await seat.player.getTurn({ factionId: seat.factionId, gameId: game.gameId, turnNumber: 1 }));
      replies.push(await seat.player.listTurns({ factionId: seat.factionId, gameId: game.gameId }));
      replies.push(await seat.player.getGame({ gameId: game.gameId }));
    }
    expect(expectShape(replies[2] as Reply, turnsReply).turns.length).toBeGreaterThanOrEqual(played);
    for (const reply of replies) expect(scanForLeaks(reply.body), reply.action).toEqual([]);
    // Dice RESULTS are part of the game: the report may say what was rolled.
    expect(text(replies[0]?.body)).toContain("roll");
    if (!ended)
      expect(await turnOf(ana, game.gameId, "republic", played + 1)).toMatchObject({ turnNumber: played + 1 });
  });
});
