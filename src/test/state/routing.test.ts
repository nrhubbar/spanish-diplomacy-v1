// Paths are built in one place, and the guard routes a player who left a game for online play.
import { describe, expect, it } from "vitest";
import type { GameId } from "../../main/game/types";
import { exitGame, joinOnlineGame, openSetup, returnHome, startGame } from "../../main/state/gameActions";
import { guardRoute, onlinePaths, paths } from "../../main/state/routing";
import type { Session } from "../../main/state/session";
import { afterGameUsed, initialUiState, uiSlice } from "../../main/state/uiSlice";

const idle = { phase: "idle" } as Session;

describe("the online paths", () => {
  it("builds each screen's path, encoding what the player typed", () => {
    expect(onlinePaths.games).toBe("/online");
    expect(onlinePaths.new).toBe("/online/new");
    expect(onlinePaths.join()).toBe("/online/join");
    expect(onlinePaths.join("AB CD")).toBe("/online/join/AB%20CD");
    expect(onlinePaths.game("g1")).toBe("/online/game/g1");
  });
});

describe("where the guard sends a player", () => {
  it("sends a player who left for online play to the games, and anyone else to the session's screen", () => {
    expect(guardRoute(idle, "online")).toBe(paths.online);
    expect(guardRoute(idle, undefined)).toBe(paths.home);
    expect(guardRoute({ phase: "setup" } as Session, "online")).toBe(paths.setup);
  });

  it("remembers leaving for online play until the player leaves another way or starts again", () => {
    const reduce = uiSlice.reducer;
    const left = reduce(initialUiState(), exitGame({ to: "online" }));
    expect(left.afterGame).toBe("online");
    for (const next of [
      exitGame(),
      returnHome(),
      openSetup(),
      startGame(),
      joinOnlineGame("g2" as GameId),
      afterGameUsed()
    ]) {
      expect(reduce(left, next).afterGame).toBeUndefined();
    }
  });
});
