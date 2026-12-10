import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cast, expectShape, type Player } from "../support/driver";
import { spain, startTable, untilTurn, type Table } from "../support/game";
import { findOrders } from "../support/orders";
import { gameReply } from "../support/schemas";
import { connect, socketAddress, type Watch } from "../support/socket";
import { currentTarget } from "../support/target";

/**
 * The push-only socket: it says THAT a game changed (and to which version), never what changed.
 * Runs where the target has a socket: a deployed stage, and the local server.
 */
const target = currentTarget();
const url = target.socketUrl;

describe.skipIf(url === undefined || target.capabilities.maxActors < 3)("socket", () => {
  let ana: Player;
  let bea: Player;
  let dan: Player;
  let table: Table;
  const open: Watch[] = [];
  const watcher = async (player: Player): Promise<Watch> => {
    const watch = await connect(socketAddress(url ?? "", await player.authorization()));
    open.push(watch);
    return watch;
  };

  beforeAll(async () => {
    [ana, bea, dan] = cast(target, "socket", ["ana", "bea", "dan"]) as [Player, Player, Player];
    table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
  });
  afterAll(() => {
    for (const watch of open) watch.close();
  });

  it("refuses a connection with no token, or a token that is not one", async () => {
    await expect(connect(url ?? "")).rejects.toThrow(/refused|did not open/u);
    await expect(connect(`${url ?? ""}?token=not.a.token`)).rejects.toThrow(/refused|did not open/u);
    await expect(connect(`${url ?? ""}?token=`)).rejects.toThrow(/refused|did not open/u);
  });

  it("answers ping with pong, and watch with the game's turn and version", async () => {
    const watch = await watcher(ana);
    watch.send({ type: "ping" });
    await watch.next("pong", (message) => message.type === "pong");
    watch.send({ gameId: table.gameId, type: "watch" });
    const watching = await watch.next("watching", (message) => message.type === "watching");
    const game = expectShape(await ana.getGame({ gameId: table.gameId }), gameReply).game;
    expect(watching).toEqual({ gameId: table.gameId, turnNumber: 1, type: "watching", version: game.version });
  });

  it("refuses to watch a game the caller has no part in, one that does not exist, and anything malformed, all the same way", async () => {
    const watch = await watcher(dan);
    const attempts: unknown[] = [
      { gameId: table.gameId, type: "watch" },
      { gameId: "g-000000000000000000000000", type: "watch" },
      { type: "watch" },
      { gameId: 5, type: "watch" },
      { gameId: "a b", type: "watch" },
      { type: "subscribe" },
      "not json",
      "[]",
      JSON.stringify({ gameId: table.gameId, pad: "x".repeat(2000), type: "watch" })
    ];
    for (const attempt of attempts) {
      watch.send(attempt);
      await watch.next(`refused for ${JSON.stringify(attempt).slice(0, 60)}`, (message) => message.type === "refused");
    }
    expect(watch.seen.every((message) => message.type === "refused")).toBe(true);
    expect(watch.strays).toEqual([]);
  });

  it("tells a watcher that the game changed when another player ends their turn, and again when the turn resolves", async () => {
    const watch = await watcher(ana);
    watch.send({ gameId: table.gameId, type: "watch" });
    await watch.next("watching", (message) => message.type === "watching");
    const found = await findOrders(bea, table.gameId, "north", 1, spain, { moves: 1 });
    expectShape(
      await bea.stopSeat({ factionId: "north", gameId: table.gameId, revision: found.revision, turnNumber: 1 }),
      gameReply
    );
    const sent = await watch.next(
      "orders-sent",
      (message) => message.type === "game-changed" && message.kind === "orders-sent"
    );
    expect(sent).toMatchObject({ gameId: table.gameId, kind: "orders-sent", turnNumber: 1 });
    const seen = expectShape(await ana.getGame({ gameId: table.gameId }), gameReply).game;
    expect(sent.type === "game-changed" ? sent.version : 0).toBe(seen.version);
    // The push is only a nudge: it says nothing of the orders.
    expect(Object.keys(sent).sort()).toEqual(["gameId", "kind", "turnNumber", "type", "version"]);
    const mine = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 1 });
    expectShape(
      await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: mine.revision, turnNumber: 1 }),
      gameReply
    );
    await untilTurn(ana, table.gameId, 2);
    const resolved = await watch.next(
      "turn-resolved",
      (message) => message.type === "game-changed" && message.kind === "turn-resolved"
    );
    expect(resolved).toMatchObject({ gameId: table.gameId, turnNumber: 2 });
    expect(watch.strays).toEqual([]);
  });
});
