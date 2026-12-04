import { describe, expect, it } from "vitest";
import { cast, expectShape, type Player } from "../support/driver";
import { expectRefusal, getGame, spain, startTable, turnOf, untilTurn } from "../support/game";
import { findOrders } from "../support/orders";
import { gameReply, ordersReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/**
 * Taking End Turn back (StartSeat with `reopen: true`): a seat that has sent can change its orders
 * until the turn is played, and what the turn is played with is what was sent last.
 */
const target = currentTarget();
const people = target.capabilities.maxActors;

describe.skipIf(people < 2)("reopening a seat that has sent", () => {
  it("send, reopen, change, send again: the turn is played with the changed orders", async () => {
    const [ana, bea] = cast(target, "reopen", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const first = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 2 });
    expect(first.orders.length).toBeGreaterThan(1);
    const sent = expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: first.revision, turnNumber: 1 }), gameReply).game;
    expect(sent.seats.find((seat) => seat.factionId === "republic")?.planning).toBe(false);
    expectRefusal(await ana.createOrders({ factionId: "republic", gameId: table.gameId, orders: [], revision: first.revision + 1, turnNumber: 1 }), "turn-ended");

    const reopened = expectShape(await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, turnNumber: 1 }), gameReply).game;
    expect(reopened.seats.find((seat) => seat.factionId === "republic")?.planning).toBe(true);
    // The orders sent are still the draft, and the revision has risen past the End Turn.
    const draft = (await turnOf(ana, table.gameId, "republic", 1));
    expect(draft.orders?.orders).toEqual(first.orders);
    expect(draft.orders?.revision).toBe(first.revision + 1);
    expect(draft.planning).toBe(true);
    // A late copy of the first End Turn changes nothing.
    expectRefusal(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: first.revision, turnNumber: 1 }), "wrong-revision");
    // Change to just the first order, and send again.
    const changed = first.orders.slice(0, 1);
    const saved = expectShape(await ana.createOrders({ factionId: "republic", gameId: table.gameId, orders: [...changed], revision: (draft.orders?.revision ?? 0) + 1, turnNumber: 1 }), ordersReply).orders;
    expect(saved.orders).toEqual(changed);
    expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: saved.revision, turnNumber: 1 }), gameReply);
    const theirs = await findOrders(bea, table.gameId, "north", 1, spain, { moves: 1 });
    expectShape(await bea.stopSeat({ factionId: "north", gameId: table.gameId, revision: theirs.revision, turnNumber: 1 }), gameReply);
    await untilTurn(ana, table.gameId, 2);
    const played = (await turnOf(ana, table.gameId, "republic", 2)).report?.submittedOrders.map((order) => JSON.stringify(order)) ?? [];
    expect(played).toContain(JSON.stringify(changed[0]));
    expect(played).not.toContain(JSON.stringify(first.orders[1]));
    // The turn is played: taking it back is refused.
    expectRefusal(await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, turnNumber: 1 }), "wrong-turn");
  });

  it("tied to the revision it saw: a late reopen after a re-send is refused wrong-revision, and one without a revision still works", async () => {
    const [ana, bea] = cast(target, "reopen-rev", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const mine = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 1 });
    expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: mine.revision, turnNumber: 1 }), gameReply);
    expectShape(await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, revision: mine.revision, turnNumber: 1 }), gameReply);
    expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: mine.revision + 1, turnNumber: 1 }), gameReply);
    expectRefusal(await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, revision: mine.revision, turnNumber: 1 }), "wrong-revision");
    expect((await getGame(ana, table.gameId)).seats.find((seat) => seat.factionId === "republic")?.planning).toBe(false);
    expectShape(await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, turnNumber: 1 }), gameReply);
  });

  it("stops after five reopens in a turn with too-many-changes", async () => {
    const [ana, bea] = cast(target, "reopen-cap", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    let revision = 0;
    for (let round = 0; round < 5; round += 1) {
      expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision, turnNumber: 1 }), gameReply);
      expectShape(await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, revision, turnNumber: 1 }), gameReply);
      revision += 1;
    }
    expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision, turnNumber: 1 }), gameReply);
    expectRefusal(await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, revision, turnNumber: 1 }), "too-many-changes");
    const seat = (await getGame(ana, table.gameId)).seats.find((item) => item.factionId === "republic");
    expect(seat?.reopenable).toBeUndefined();
  });
});

/** The server that holds each StartSeat and StopSeat for a random moment (scripts/dev-server.ts, DEV_JITTER_MS), so the two calls land either way round. */
describe.skipIf(target.jitterUrl === undefined)("the reopen racing the last End Turn", () => {
  it("is decided by whoever is saved first, and both outcomes happen and both are clean", async () => {
    const seen = { reopenWon: 0, stopWon: 0 };
    for (let round = 0; round < 60 && (seen.reopenWon < 2 || seen.stopWon < 2); round += 1) {
      const [ana, bea] = cast(target, `race-${String(round)}`, ["ana", "bea"], { via: "jitter" }) as [Player, Player];
      const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: 0, turnNumber: 1 }), gameReply);
      const [stop, reopen] = await Promise.all([
        bea.stopSeat({ factionId: "north", gameId: table.gameId, revision: 0, turnNumber: 1 }),
        ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, revision: 0, turnNumber: 1 })
      ]);
      expect(stop.status, JSON.stringify(stop.body)).toBe(200);
      if (reopen.status === 200) {
        // The reopen was saved first: the turn is not ready, not now and not after the sweep has run.
        seen.reopenWon += 1;
        if (seen.reopenWon <= 2) await new Promise((done) => setTimeout(done, 2500));
        const game = await getGame(ana, table.gameId);
        expect(game.turnNumber).toBe(1);
        expect(game.seats.find((seat) => seat.factionId === "republic")?.planning).toBe(true);
        expect(game.seats.find((seat) => seat.factionId === "north")?.planning).toBe(false);
      } else {
        // The End Turn was saved first and played the turn: the reopen is told wrong-turn.
        seen.stopWon += 1;
        expectRefusal(reopen, "wrong-turn");
        expect((await getGame(ana, table.gameId)).turnNumber).toBe(2);
      }
    }
    expect(seen.reopenWon, "the reopen never won in 60 rounds").toBeGreaterThan(0);
    expect(seen.stopWon, "the End Turn never won in 60 rounds").toBeGreaterThan(0);
  }, 240_000);
});

/** The server whose End Turn cannot resolve inline (DEV_INLINE_RESOLVE=down): a turn every seat has ended waits for the sweep. */
describe.skipIf(target.downUrl === undefined)("with the turn service down for End Turn", () => {
  it("an untimed game: reopen takes the due-now row away, and sending again puts it back, so the sweep plays the turn", async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const [ana, bea] = cast(target, `down-${String(attempt)}`, ["ana", "bea"], { via: "down" }) as [Player, Player];
      const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      expectShape(await bea.stopSeat({ factionId: "north", gameId: table.gameId, revision: 0, turnNumber: 1 }), gameReply);
      // The last End Turn: the turn is ready, and only the sweep (every 1.5 s) will play it.
      expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: 0, turnNumber: 1 }), gameReply);
      const reopened = await ana.startSeat({ factionId: "republic", gameId: table.gameId, reopen: true, revision: 0, turnNumber: 1 });
      // If the sweep got there first, this round proves nothing: try again with a new game.
      if (reopened.status !== 200) { expectRefusal(reopened, "wrong-turn"); continue; }
      // Row gone: the sweep leaves the turn alone for as long as the seat is open.
      await new Promise((done) => setTimeout(done, 4000));
      expect((await getGame(ana, table.gameId)).turnNumber).toBe(1);
      // Sent again, with the service still down: the due-now row is back, and the sweep plays the turn.
      expectShape(await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: 1, turnNumber: 1 }), gameReply);
      expect((await untilTurn(ana, table.gameId, 2, { timeoutMs: 15_000 })).turnNumber).toBe(2);
      return;
    }
    throw new Error("The sweep got ahead of the reopen four times in a row.");
  }, 120_000);
});
