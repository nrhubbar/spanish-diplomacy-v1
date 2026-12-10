import { describe, expect, it } from "vitest";
import { cast, codeOf, expectShape, type Player, type Reply } from "../support/driver";
import {
  expectRefusal,
  getGame,
  openLobby,
  spain,
  startTable,
  turnOf,
  untilTurn,
  unlessBusy,
  type Seat
} from "../support/game";
import { findOrders } from "../support/orders";
import { gameReply, ordersReply, refusalSchema, turnsReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/**
 * Callers who arrive at the same instant. Each test fires its calls together (Promise.all) and
 * asserts what must hold whoever the server happened to serve first.
 */
const target = currentTarget();
const people = target.capabilities.maxActors;

const statuses = (replies: readonly Reply[]): number[] => replies.map((reply) => reply.status).sort();

describe.skipIf(people < 2)("concurrency", () => {
  it("two saves with the same revision: one wins, the other is stale-revision and is shown the saved copy", async () => {
    const [ana, bea] = cast(target, "race-save", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const mine = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 1 });
    expect(mine.orders).toHaveLength(1);
    let revision = mine.revision;
    for (let round = 0; round < 6; round += 1) {
      revision += 1;
      const lists = [[], [...mine.orders]];
      const replies = await Promise.all(
        lists.map((orders) =>
          ana.createOrders({ factionId: "republic", gameId: table.gameId, orders, revision, turnNumber: 1 })
        )
      );
      expect(
        statuses(replies),
        `round ${String(round)}: ${JSON.stringify(replies.map((reply) => reply.body))}`
      ).toEqual([200, 409]);
      const winner = replies.findIndex((reply) => reply.status === 200);
      const loser = replies[1 - winner] as Reply;
      expectRefusal(loser, "stale-revision");
      const saved = expectShape(replies[winner] as Reply, ordersReply).orders;
      expect(saved.revision).toBe(revision);
      expect(saved.orders).toEqual(lists[winner]);
      expect(expectShape(loser, refusalSchema, 409).saved).toEqual({ ended: false, orders: lists[winner], revision });
      // What the server holds is what the winner sent, not a blend.
      expect((await turnOf(ana, table.gameId, "republic", 1)).orders).toEqual({ orders: lists[winner], revision });
    }
  });

  it("two people end the turn at the same instant: it resolves once", async () => {
    const [ana, bea] = cast(target, "race-end", ["ana", "bea"]) as [Player, Player];
    const seats: Seat[] = [
      { factionId: "republic", player: ana },
      { factionId: "north", player: bea }
    ];
    const table = await startTable(ana, spain, [seats[1] as Seat], "republic");
    for (let turn = 1; turn <= 3; turn += 1) {
      const saved: Awaited<ReturnType<typeof findOrders>>[] = [];
      for (const seat of seats)
        saved.push(await findOrders(seat.player, table.gameId, seat.factionId, turn, spain, { moves: 1 }));
      const replies = await Promise.all(
        seats.map((seat, index) =>
          seat.player.stopSeat({
            factionId: seat.factionId,
            gameId: table.gameId,
            revision: saved[index]?.revision ?? 0,
            turnNumber: turn
          })
        )
      );
      expect(
        replies.map((reply) => reply.status),
        JSON.stringify(replies.map((reply) => reply.body))
      ).toEqual([200, 200]);
      const game = await untilTurn(ana, table.gameId, turn + 1);
      expect(game.turnNumber, "the turn resolved twice").toBe(turn + 1);
      expect(game.seats.filter((seat) => seat.planning).map((seat) => seat.factionId)).toEqual(["republic", "north"]);
      const past = expectShape(await ana.listTurns({ gameId: table.gameId }), turnsReply).turns.map(
        (item) => item.turnNumber
      );
      expect(past, "turns on record").toEqual(Array.from({ length: turn }, (_, index) => index + 1));
    }
  });

  /** Three people each send End Turn five times at once (15 calls); returns every reply and the game after. */
  async function endTogether(label: string) {
    const [ana, bea, cy] = cast(target, label, ["ana", "bea", "cy"]) as [Player, Player, Player];
    const seats: Seat[] = [
      { factionId: "republic", player: ana },
      { factionId: "north", player: bea },
      { factionId: "south", player: cy }
    ];
    const table = await startTable(ana, spain, seats.slice(1), "republic");
    const revisions: number[] = [];
    for (const seat of seats)
      revisions.push((await findOrders(seat.player, table.gameId, seat.factionId, 1, spain, { moves: 1 })).revision);
    const calls = seats.flatMap((seat, index) =>
      Array.from({ length: 5 }, () =>
        seat.player.stopSeat({
          factionId: seat.factionId,
          gameId: table.gameId,
          revision: revisions[index] ?? 0,
          turnNumber: 1
        })
      )
    );
    const replies = await Promise.all(calls);
    const game = await untilTurn(ana, table.gameId, 2);
    return { ana, game, replies, table };
  }

  it.skipIf(people < 3)(
    "three people end the turn together, each repeating End Turn five times at once: the turn resolves once and nobody is hurt",
    async () => {
      const { ana, game, replies, table } = await endTogether("race-three");
      // A repeat that arrives after the turn resolved is wrong-turn; every other answer is a success.
      for (const reply of replies.filter((item) => item.status !== 200))
        expect(["wrong-turn", "busy"], JSON.stringify(reply.body)).toContain(codeOf(reply));
      expect(replies.filter((reply) => reply.status === 200).length).toBeGreaterThanOrEqual(3);
      expect(game.turnNumber).toBe(2);
      expect(expectShape(await ana.listTurns({ gameId: table.gameId }), turnsReply).turns).toHaveLength(1);
    }
  );

  // Fixed in the server: a repeat of an End Turn for a seat that has ended is a no-op whatever the deadline row says.
  it("a repeated End Turn is never refused deadline-passed in a game with no timer", async () => {
    const { replies } = await endTogether("race-three-strict");
    expect(replies.map(codeOf).filter((code) => code === "deadline-passed")).toEqual([]);
  });

  it("a repeated End Turn is safe while the others are still planning", async () => {
    const [ana, bea] = cast(target, "repeat-end", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const found = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 1 });
    const replies = await Promise.all(
      Array.from({ length: 5 }, () =>
        ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: found.revision, turnNumber: 1 })
      )
    );
    for (const reply of replies) expectShape(reply, gameReply);
    const game = await getGame(ana, table.gameId);
    expect(game.turnNumber).toBe(1);
    expect(game.seats.map((seat) => [seat.factionId, seat.planning])).toEqual([
      ["republic", false],
      ["north", true],
      ["south", false]
    ]);
    // bea ends: the turn resolves, once.
    expectShape(
      await bea.stopSeat({ factionId: "north", gameId: table.gameId, revision: 0, turnNumber: 1 }),
      gameReply
    );
    expect((await untilTurn(ana, table.gameId, 2)).turnNumber).toBe(2);
    // Her orders were saved first: the end of the turn took the revision of the orders she had saved.
    expect(expectShape(await ana.listTurns({ gameId: table.gameId }), turnsReply).turns).toHaveLength(1);
  });

  it("StartGame twice at once starts one game, and a third StartGame later changes nothing", async () => {
    const [ana, bea] = cast(target, "race-start", ["ana", "bea"]) as [Player, Player];
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expectShape(await bea.readySeat({ gameId: lobby.gameId, ready: true }), gameReply);
    const replies = await Promise.all([
      ana.startGame({ gameId: lobby.gameId }),
      ana.startGame({ gameId: lobby.gameId })
    ]);
    for (const reply of replies)
      expect(expectShape(reply, gameReply).game).toMatchObject({ status: "PLAYING", turnNumber: 1 });
    const found = await findOrders(ana, lobby.gameId, "republic", 1, spain, { moves: 1 });
    const again = expectShape(await ana.startGame({ gameId: lobby.gameId }), gameReply).game;
    expect(again).toMatchObject({ status: "PLAYING", turnNumber: 1 });
    // The start did not wipe what was saved.
    expect((await turnOf(ana, lobby.gameId, "republic", 1)).orders).toEqual({
      orders: found.orders,
      revision: found.revision
    });
  });

  it.skipIf(people < 3)("two people taking the same open seat: one has it, the other is told it is taken", async () => {
    const [ana, bea, cy] = cast(target, "race-seat", ["ana", "bea", "cy"]) as [Player, Player, Player];
    const lobby = await openLobby(ana, spain, [], "republic");
    const replies = await Promise.all(
      [bea, cy].map((player) =>
        player.associateSeat({ factionId: "north", gameId: lobby.gameId, inviteCode: lobby.inviteCode })
      )
    );
    expect(statuses(replies)).toEqual([200, 409]);
    expectRefusal(replies.find((reply) => reply.status === 409) as Reply, "seat-taken");
    const game = await getGame(ana, lobby.gameId);
    expect(game.seats.filter((seat) => seat.holder === "PERSON")).toHaveLength(2);
    await ana.deleteGame({ gameId: lobby.gameId });
  });

  it("a flood of creations, saves and reads in one game loses nothing and never says busy", async () => {
    const [ana, bea] = cast(target, "flood", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const made = await Promise.all(
      Array.from({ length: 6 }, () => ana.createGame({ scenarioId: spain, timerMinutes: 0 }))
    );
    const games = made.map((reply) => expectShape(reply, gameReply).game);
    expect(new Set(games.map((game) => game.gameId)).size).toBe(6);
    expect(new Set(games.map((game) => game.inviteCode)).size).toBe(6);
    const mixed = await Promise.all([
      unlessBusy(() =>
        ana.createOrders({ factionId: "republic", gameId: table.gameId, orders: [], revision: 1, turnNumber: 1 })
      ),
      unlessBusy(() =>
        bea.createOrders({ factionId: "north", gameId: table.gameId, orders: [], revision: 1, turnNumber: 1 })
      ),
      ana.getGame({ gameId: table.gameId }),
      bea.getGame({ gameId: table.gameId }),
      ana.getTurn({ gameId: table.gameId, turnNumber: 1 }),
      bea.listGames()
    ]);
    for (const reply of mixed) expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    for (const game of games) await ana.deleteGame({ gameId: game.gameId });
  });
});
