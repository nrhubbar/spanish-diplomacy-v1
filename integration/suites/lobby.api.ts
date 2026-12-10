import { describe, expect, it } from "vitest";
import { cast, expectShape, type Player } from "../support/driver";
import { expectRefusal, getGame, openLobby, spain } from "../support/game";
import { chatReply, gameReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/** The lobby before a game: Ready, switching side, and the table talk that carries into the game. */
const target = currentTarget();

describe.skipIf(target.capabilities.maxActors < 2)("lobby", () => {
  it("Start waits for every guest's Ready", async () => {
    const [ana, bea] = cast(target, "lobby-ready", ["ana", "bea"]) as [Player, Player];
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expectRefusal(await ana.startGame({ gameId: lobby.gameId }), "not-ready");
    const ready = expectShape(await bea.readySeat({ gameId: lobby.gameId, ready: true }), gameReply).game;
    expect(ready.seats.find((seat) => seat.factionId === "north")?.ready).toBe(true);
    expect(ready.seats.find((seat) => seat.factionId === "republic")).toMatchObject({ host: true });
    expect(expectShape(await ana.startGame({ gameId: lobby.gameId }), gameReply).game.status).toBe("PLAYING");
  });

  it("switching side clears Ready", async () => {
    const [ana, bea] = cast(target, "lobby-switch", ["ana", "bea"]) as [Player, Player];
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expectShape(await bea.readySeat({ gameId: lobby.gameId, ready: true }), gameReply);
    const moved = expectShape(
      await bea.associateSeat({ factionId: "south", gameId: lobby.gameId, move: true }),
      gameReply
    ).game;
    expect(moved.seats.find((seat) => seat.factionId === "north")).toMatchObject({ holder: "OPEN" });
    expect(moved.seats.find((seat) => seat.factionId === "north")?.ready).toBeUndefined();
    expect(moved.seats.find((seat) => seat.factionId === "south")).toMatchObject({ holder: "PERSON", mine: true });
    expect(moved.seats.find((seat) => seat.factionId === "south")?.ready).toBeUndefined();
    await ana.deleteGame({ gameId: lobby.gameId });
  });

  it("lobby chat carries into the game", async () => {
    const [ana, bea] = cast(target, "lobby-chat", ["ana", "bea"]) as [Player, Player];
    const lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const line = "Good evening, everyone.";
    expectShape(
      await bea.call("ChatSay", {
        channel: "table",
        factionId: "north",
        gameId: lobby.gameId,
        text: line,
        turnNumber: 1
      }),
      chatReply
    );
    const seen = expectShape(await ana.getGame({ gameId: lobby.gameId }), gameReply).game;
    expect(seen.status).toBe("LOBBY");
    const asHost = await ana.call("GetGame", { factionId: "republic", gameId: lobby.gameId });
    expect(JSON.stringify(expectShape(asHost, gameReply).game.chat)).toContain(line);
    expectRefusal(
      await ana.call("ChatOpenGroup", {
        factionId: "republic",
        gameId: lobby.gameId,
        members: ["republic", "north"],
        turnNumber: 1
      }),
      "not-started"
    );
    expectShape(await bea.readySeat({ gameId: lobby.gameId, ready: true }), gameReply);
    expectShape(await ana.startGame({ gameId: lobby.gameId }), gameReply);
    const after = await bea.call("GetGame", { factionId: "north", gameId: lobby.gameId });
    expect(JSON.stringify(expectShape(after, gameReply).game.chat)).toContain(line);
    expect((await getGame(bea, lobby.gameId)).status).toBe("PLAYING");
  });
});
