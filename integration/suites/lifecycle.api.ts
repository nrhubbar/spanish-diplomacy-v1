import { describe, expect, it } from "vitest";
import { cast, expectShape, type Player } from "../support/driver";
import {
  allGames,
  expectRefusal,
  getGame,
  openLobby,
  playTurn,
  spain,
  startTable,
  turnOf,
  untilGame,
  untilTurn,
  type Seat
} from "../support/game";
import { findOrders } from "../support/orders";
import { currentTurnReply, deletedReply, gameReply, ordersReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/** A game's life: lobby, take-overs, pausing, the idle stop, deletion. */
const target = currentTarget();
const people = target.capabilities.maxActors;
const fast = target.capabilities.fastClock;

describe.skipIf(people < 2)("lifecycle", () => {
  it("fills a lobby seat by seat; a full lobby refuses more; open seats become computers on start", async () => {
    const [ana, bea, cy] = cast(target, "lobby", ["ana", "bea", "cy"]) as [Player, Player, Player];
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expect(await getGame(ana, lobby.gameId)).toMatchObject({ status: "LOBBY" });
    if (people >= 3) {
      expect(
        expectShape(
          await cy.associateSeat({ factionId: "south", gameId: lobby.gameId, inviteCode: lobby.inviteCode }),
          gameReply
        ).game.seats.every((seat) => seat.holder === "PERSON")
      ).toBe(true);
      // Everyone is in: the host's own invite is no use to the host.
      expectRefusal(await ana.associateSeat({ factionId: "south", gameId: lobby.gameId }), "seat-taken");
      expectShape(await cy.disassociateSeat({ factionId: "south", gameId: lobby.gameId }), gameReply);
    }
    expectShape(await bea.readySeat({ gameId: lobby.gameId, ready: true }), gameReply);
    const started = expectShape(await ana.startGame({ gameId: lobby.gameId }), gameReply).game;
    expect(started.seats.map((seat) => seat.holder)).toEqual(["PERSON", "PERSON", "COMPUTER"]);
    // No seats can be taken or given back once it is under way.
    expectRefusal(await bea.disassociateSeat({ factionId: "north", gameId: lobby.gameId }), "not-lobby");
  });

  it("lets a host give up their own seat and still run the game", async () => {
    const [ana, bea] = cast(target, "host-leaves", ["ana", "bea"]) as [Player, Player];
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expectShape(await ana.disassociateSeat({ factionId: "republic", gameId: lobby.gameId }), gameReply);
    const view = await getGame(ana, lobby.gameId);
    expect(view).toMatchObject({ host: true, inviteCode: lobby.inviteCode });
    expect(view.seats.map((seat) => seat.mine)).toEqual([false, false, false]);
    expectShape(await bea.readySeat({ gameId: lobby.gameId, ready: true }), gameReply);
    expect(expectShape(await ana.startGame({ gameId: lobby.gameId }), gameReply).game.status).toBe("PLAYING");
    // The game waits for its one person; the host, with no seat, cannot send for them.
    expectRefusal(
      await ana.stopSeat({ factionId: "north", gameId: lobby.gameId, revision: 0, turnNumber: 1 }),
      "not-your-seat"
    );
    expectShape(
      await bea.stopSeat({ factionId: "north", gameId: lobby.gameId, revision: 0, turnNumber: 1 }),
      gameReply
    );
    expect((await untilTurn(ana, lobby.gameId, 2)).turnNumber).toBe(2);
  });

  it("removes a deleted lobby for everyone: id, invite code and lists", async () => {
    const [ana, bea, dan] = cast(target, "delete", ["ana", "bea", "dan"]) as [Player, Player, Player | undefined];
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expect((await allGames(bea)).map((game) => game.gameId)).toContain(lobby.gameId);
    expect(expectShape(await ana.deleteGame({ gameId: lobby.gameId }), deletedReply).gameId).toBe(lobby.gameId);
    for (const player of [ana, bea, ...(dan === undefined ? [] : [dan])]) {
      expectRefusal(await player.getGame({ gameId: lobby.gameId }), "unknown-game");
      expectRefusal(await player.getGame({ inviteCode: lobby.inviteCode }), "unknown-game");
      expect((await allGames(player)).map((game) => game.gameId)).not.toContain(lobby.gameId);
    }
    expectRefusal(
      await bea.associateSeat({ factionId: "north", gameId: lobby.gameId, inviteCode: lobby.inviteCode }),
      "unknown-game"
    );
  });

  it.skipIf(people < 3)("hands a computer seat to a third person in the middle of the game", async () => {
    const [ana, bea, cy] = cast(target, "takeover", ["ana", "bea", "cy"]) as [Player, Player, Player];
    const seats: Seat[] = [
      { factionId: "republic", player: ana },
      { factionId: "north", player: bea }
    ];
    // The seed keeps the dice from ending the game on a victory before the hand-over is over.
    const table = await startTable(ana, spain, [seats[1] as Seat], "republic", 0, "takeover");
    await playTurn(table, seats, 1);
    // Turn 2: cy asks for the south from the computer; only the host's yes gives it.
    const asked = expectShape(
      await cy.requestSeat({ factionId: "south", gameId: table.gameId, inviteCode: table.inviteCode }),
      gameReply
    ).game;
    expect(asked.seats.find((seat) => seat.factionId === "south")).toMatchObject({
      holder: "COMPUTER",
      requested: true
    });
    expectRefusal(await cy.getTurn({ factionId: "south", gameId: table.gameId, turnNumber: 2 }), "unknown-game");
    expectShape(await ana.approveSeat({ factionId: "south", gameId: table.gameId }), gameReply);
    const mine = await getGame(cy, table.gameId);
    expect(mine.seats.find((seat) => seat.factionId === "south")).toMatchObject({
      holder: "PERSON",
      mine: true,
      planning: true
    });
    expect(mine.inviteCode, "a seat holder is shown the invite code").toBe(table.inviteCode);
    expect((await allGames(cy)).map((game) => game.gameId)).toContain(table.gameId);
    // The computer's draft is theirs to change, from revision 0.
    const theirs = expectShape(await cy.getTurn({ gameId: table.gameId, turnNumber: 2 }), currentTurnReply).turn;
    expect(theirs.orders?.revision).toBe(0);
    // The turn now waits for three people: the two who end it first do not resolve it.
    for (const seat of seats) await playTurn(table, [seat], 2, { noWait: true });
    expect((await getGame(ana, table.gameId)).turnNumber).toBe(2);
    const found = await findOrders(cy, table.gameId, "south", 2, spain, { moves: 1 });
    expect(found.orders.length).toBeGreaterThan(0);
    expectShape(
      await cy.stopSeat({ factionId: "south", gameId: table.gameId, revision: found.revision, turnNumber: 2 }),
      gameReply
    );
    const after = await untilTurn(ana, table.gameId, 3);
    // Whatever the dice, the turn was played: the game is on turn 3, or it ended on a victory (then there is no turn 3 to plan).
    expect(after.status === "ENDED" || after.turnNumber === 3).toBe(true);
    if (after.status === "ENDED") {
      expect(target.capabilities.seeds, "seed 'takeover' no longer keeps this game going; pick another").toBe(false);
      return;
    }
    expect(
      (
        await untilGame(
          cy,
          table.gameId,
          "turn 3 planned by three",
          (game) => game.seats.filter((seat) => seat.planning).length === 3
        )
      ).turnNumber
    ).toBe(3);
  });

  it("pauses a solo game with its orders kept, refuses play while paused, and resumes it with the clock", async () => {
    const [ana] = cast(target, "pause", ["ana"]) as [Player];
    const table = await startTable(ana, spain, [], "republic", 10);
    const timed = await untilGame(ana, table.gameId, "its deadline", (game) => game.deadline !== undefined);
    expect(timed.status).toBe("PLAYING");
    const found = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 1 });
    const stopped = expectShape(await ana.stopGame({ gameId: table.gameId }), gameReply).game;
    expect(stopped).toMatchObject({ reason: "host", status: "STOPPED" });
    expect(stopped.deadline, "a paused game has no deadline").toBeUndefined();
    expect((await allGames(ana)).find((game) => game.gameId === table.gameId)?.status).toBe("STOPPED");
    expectRefusal(
      await ana.createOrders({
        factionId: "republic",
        gameId: table.gameId,
        orders: [],
        revision: found.revision + 1,
        turnNumber: 1
      }),
      "game-stopped"
    );
    expectRefusal(
      await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: found.revision, turnNumber: 1 }),
      "game-stopped"
    );
    expect((await turnOf(ana, table.gameId, "republic", 1)).orders?.orders, "orders kept while paused").toEqual(
      found.orders
    );
    const resumed = expectShape(await ana.startGame({ gameId: table.gameId }), gameReply).game;
    expect(resumed.status).toBe("PLAYING");
    expect(resumed.reason).toBeUndefined();
    expect(resumed.deadline, "the clock runs again").toBeTypeOf("number");
    expect((await turnOf(ana, table.gameId, "republic", 1)).orders).toEqual({
      orders: found.orders,
      revision: found.revision
    });
    // And the game plays on: one more save, then End Turn resolves the turn.
    expectShape(
      await ana.createOrders({
        factionId: "republic",
        gameId: table.gameId,
        orders: [],
        revision: found.revision + 1,
        turnNumber: 1
      }),
      ordersReply
    );
    expectShape(
      await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: found.revision + 1, turnNumber: 1 }),
      gameReply
    );
    expect((await untilTurn(ana, table.gameId, 2)).turnNumber).toBe(2);
  });

  it.skipIf(!fast)("stops a game nobody acts in after three turns, and starts it again on request", async () => {
    const [ana] = cast(target, "idle", ["ana"], { fast: true }) as [Player];
    // The seed keeps a passive game from ending on a victory first (it would then never stop for being idle).
    const table = await startTable(ana, spain, [], "republic", 10, "idle");
    const stopped = await untilGame(
      ana,
      table.gameId,
      "the idle stop",
      (game) => game.status === "STOPPED" || game.status === "ENDED",
      { timeoutMs: 60_000 }
    );
    if (stopped.status === "ENDED") {
      expect(target.capabilities.seeds, "seed 'idle' no longer keeps this game going; pick another").toBe(false);
      return;
    }
    expect(stopped.reason).toBe("idle");
    // Three turns went by with nobody sending: 1, 2 and 3 are on record and turn 4 is waiting.
    expect(stopped.turnNumber).toBe(4);
    expect(stopped.deadline).toBeUndefined();
    expectRefusal(
      await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: 0, turnNumber: 4 }),
      "game-stopped"
    );
    const resumed = expectShape(await ana.startGame({ gameId: table.gameId }), gameReply).game;
    expect(resumed).toMatchObject({ status: "PLAYING", turnNumber: 4 });
    expect(resumed.reason).toBeUndefined();
    // Back in play, and the turn goes on: the person sends at once (or, on a very slow machine, the clock gets there first).
    const sent = await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: 0, turnNumber: 4 });
    expect([200, 409], JSON.stringify(sent.body)).toContain(sent.status);
    const next = await untilTurn(ana, table.gameId, 5);
    // The turn went on: it is turn 5 and playing, or the game ended on a victory in turn 4.
    if (target.capabilities.seeds) expect(next).toMatchObject({ status: "PLAYING" });
    if (target.capabilities.seeds) expect(next.turnNumber).toBeGreaterThanOrEqual(5);
    else expect(next.status === "ENDED" || (next.turnNumber >= 5 && next.status === "PLAYING")).toBe(true);
  });
});
