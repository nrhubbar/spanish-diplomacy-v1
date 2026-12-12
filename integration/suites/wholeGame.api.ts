import { describe, expect, it } from "vitest";
import { cast, expectShape } from "../support/driver";
import {
  europe,
  europeSeats,
  playTurn,
  spain,
  startTable,
  turnOf,
  untilTurn,
  type Played,
  type Seat
} from "../support/game";
import { gameReply, pastTurnReply, turnsReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/**
 * Whole games, played through the API like three browsers would: real orders each turn, found
 * through the server's own validation (support/orders.ts), reports read by each seat, and the
 * past turns listed afterwards.
 */
const target = currentTarget();
const turnsToPlay = 4;

describe("Spain 1936: two people and a computer seat", () => {
  it("plays to turn 4 with real orders, reports and past turns", async () => {
    const [ana, bea] = cast(target, "spain", ["ana", "bea"]);
    if (ana === undefined || bea === undefined) throw new Error("cast");
    const seats: Seat[] = [
      { factionId: "republic", player: ana },
      { factionId: "north", player: bea }
    ];
    const table = await startTable(ana, spain, [seats[1] as Seat], "republic", 0, "spain-whole");
    const everything: Played[] = [];
    // Spain's goals can end the game early (ten whole territories and Madrid): the dice decide, so a
    // victory before turn 4 is a whole game too, and the checks below cover the turns it lasted.
    let lastPlayed = 0;
    let ended = false;
    for (let turn = 1; turn < turnsToPlay; turn += 1) {
      const before = await turnOf(ana, table.gameId, "republic", turn);
      expect(before.planning, `republic is planning turn ${String(turn)}`).toBe(true);
      const played = await playTurn(table, seats, turn, { mayEnd: true });
      everything.push(...played);
      lastPlayed = turn;
      // On the opening board every seat has a legal move. Later the dice may leave a seat with none
      // (it happened to the North on turn 3), so later turns are checked across the game below.
      if (turn === 1)
        for (const seat of played) expect(seat.moves, `${seat.factionId} had a move on turn 1`).toBeGreaterThan(0);
      ended = expectShape(await ana.getGame({ gameId: table.gameId }), gameReply).game.status === "ENDED";
      if (ended) break;
      // And the report of the turn just played is readable by each seat.
      for (const seat of seats) {
        const next = await turnOf(seat.player, table.gameId, seat.factionId, turn + 1);
        expect(next.report?.turnNumber, `${seat.factionId}'s report`).toBe(turn);
        if (turn === 1) expect(next.report?.submittedOrders.length ?? 0).toBeGreaterThan(0);
        expect(next.planning).toBe(true);
      }
    }
    // What the dice give a seat to do is only known where the dice are pinned (a seeded local game).
    if (target.capabilities.seeds) {
      for (const { factionId } of seats)
        expect(
          everything.filter((seat) => seat.factionId === factionId && seat.moves > 0).length,
          `${factionId} had a move on some turn`
        ).toBeGreaterThan(0);
      expect(
        everything.some((seat) => seat.attacks > 0),
        "some seat attacked a place it did not hold alone"
      ).toBe(true);
    }
    const game = expectShape(await ana.getGame({ gameId: table.gameId }), gameReply).game;
    expect(game.status).toBe(ended ? "ENDED" : "PLAYING");
    if (!ended) expect(game.turnNumber).toBe(turnsToPlay);
    expect(game.seats.map((seat) => seat.holder)).toEqual(["PERSON", "PERSON", "COMPUTER"]);

    // Past turns, one by one and as a list, from each seat's point of view.
    for (const seat of seats) {
      const listed = expectShape(
        await seat.player.listTurns({ factionId: seat.factionId, gameId: table.gameId }),
        turnsReply
      );
      expect(listed.turns.map((turn) => turn.turnNumber)).toEqual(Array.from({ length: lastPlayed }, (_, i) => i + 1));
      for (const turn of listed.turns) expect(turn.outcomes.length).toBeGreaterThan(0);
      // A game that ended keeps its last turn as the current one: the past turn read is one before it.
      const pick = Math.min(2, ended ? lastPlayed - 1 : lastPlayed);
      if (pick < 1) continue;
      const one = expectShape(
        await seat.player.getTurn({ factionId: seat.factionId, gameId: table.gameId, turnNumber: pick }),
        pastTurnReply
      ).turn;
      expect(one.turnNumber).toBe(pick);
      expect(one.outcomes).toEqual(listed.turns[pick - 1]?.outcomes);
    }
  });
});

describe("Europe 1805: three people", () => {
  it("plays to turn 4 with real orders", async () => {
    const [ana, bea, cy] = cast(target, "europe", ["ana", "bea", "cy"]);
    if (ana === undefined || bea === undefined || cy === undefined) throw new Error("cast");
    const [first, second, third] = europeSeats;
    const seats: Seat[] = [
      { factionId: first, player: ana },
      { factionId: second, player: bea },
      { factionId: third, player: cy }
    ];
    const table = await startTable(ana, europe, seats.slice(1), first, 0, "europe-whole");
    let withMoves = 0;
    let lastPlayed = 0;
    let ended = false;
    for (let turn = 1; turn < turnsToPlay && !ended; turn += 1) {
      const played = await playTurn(table, seats, turn, { mayEnd: true });
      withMoves += played.filter((seat) => seat.moves > 0).length;
      lastPlayed = turn;
      const view = await untilTurn(ana, table.gameId, turn + 1);
      expect(view.seats.filter((seat) => seat.holder === "PERSON")).toHaveLength(3);
      ended = view.status === "ENDED";
      for (const seat of seats)
        expect((await turnOf(seat.player, table.gameId, seat.factionId, turn + 1)).report?.turnNumber).toBe(turn);
    }
    // A victory ends a game early, whatever the dice; otherwise it is on turn 4. Turn 1 always has a move for someone.
    expect(withMoves, "seats with a legal move on a turn").toBeGreaterThan(0);
    const game = expectShape(await bea.getGame({ gameId: table.gameId }), gameReply).game;
    expect(game.status === "ENDED" ? ended : game.turnNumber === turnsToPlay).toBe(true);
    const listed = expectShape(await cy.listTurns({ factionId: third, gameId: table.gameId }), turnsReply);
    expect(listed.turns.map((turn) => turn.turnNumber)).toEqual(Array.from({ length: lastPlayed }, (_, i) => i + 1));
  });
});
