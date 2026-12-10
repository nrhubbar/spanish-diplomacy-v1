import { describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type { PlayerView } from "../../../main/game/types";
import { createGameReducer, type GameState } from "../../../main/state/gameSlice";
import { exitGame, joinOnlineGame, returnHome, viewReceived } from "../../../main/state/gameActions";
import { isPathAllowed, paths } from "../../../main/state/routing";
import { emptyDraft, type Session } from "../../../main/state/session";
import { faction, projected, spain, spainId, testGame, testRegistry } from "../../support/support";

const reduce = createGameReducer({ registry: testRegistry() });
const republic = faction("republic");
const idle: GameState = { session: { phase: "idle" } };

function viewOf(ready: boolean): PlayerView {
  const game = {
    assignments: {
      [faction("north")]: "computer" as const,
      [republic]: "local-human" as const,
      [faction("south")]: "computer" as const
    },
    gameId: testGame,
    history: [],
    ready: ready ? [republic] : [],
    scenarioId: spainId,
    state: { ...initialGameState(spain()), turnNumber: 2 }
  };
  const session: Session = { draft: emptyDraft, factionId: republic, game, phase: "planning" };
  const { view } = projected(spain(), session);
  return ready ? { ...view, ready: [republic] } : view;
}

describe("opening an online game from its lobby", () => {
  it("remembers the game only while no game is on screen", () => {
    expect(reduce(idle, joinOnlineGame(testGame)).joining).toBe(testGame);
    const planning = reduce(reduce(idle, joinOnlineGame(testGame)), viewReceived(viewOf(false)));
    expect(reduce(planning, joinOnlineGame(testGame))).toBe(planning);
  });
  it("takes the views of that game only", () => {
    const joining = reduce(idle, joinOnlineGame(testGame));
    expect(reduce(joining, viewReceived({ ...viewOf(false), gameId: "other" as never })).session.phase).toBe("idle");
    expect(reduce(joining, viewReceived(viewOf(false))).session.phase).toBe("planning");
  });
  it("is planning even when this player's seats are all sent already", () => {
    const next = reduce(reduce(idle, joinOnlineGame(testGame)), viewReceived(viewOf(true)));
    expect(next.session.phase).toBe("planning");
    expect(next.joining).toBeUndefined();
  });
  it("forgets it on leaving", () => {
    const joining = reduce(idle, joinOnlineGame(testGame));
    expect(reduce(joining, returnHome()).joining).toBeUndefined();
    expect(reduce(joining, exitGame()).joining).toBeUndefined();
  });
});

describe("a local game is unchanged", () => {
  it("ignores a view that comes after the player left, as before", () => {
    expect(reduce(idle, viewReceived(viewOf(false)))).toBe(idle);
  });
  it("keeps the online screens apart from a game", () => {
    expect(isPathAllowed({ phase: "idle" }, `${paths.online}/new`)).toBe(true);
    expect(isPathAllowed({ phase: "idle" }, paths.online)).toBe(true);
    expect(
      isPathAllowed(
        reduce(reduce(idle, joinOnlineGame(testGame)), viewReceived(viewOf(false))).session,
        `${paths.online}/new`
      )
    ).toBe(false);
  });
});
