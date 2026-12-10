import { type JSX, useEffect } from "react";
import { initialGameState } from "../../../main/engine/resolution";
import type { OnlineGame } from "../../../main/game/client";
import type { Remote } from "../../../main/remote";
import { useOnline } from "../../../main/screens/online/OnlineContext";
import { emptyDraft, type Session } from "../../../main/state/session";
import type { PlayerView } from "../../../main/game/types";
import { faction, projected, spain, spainId, testGame, testStore } from "../../support/support";

/** The view the host sends for that session. */
export function viewOf(): PlayerView {
  return projected(spain(), plannedStore().getState().game.session as Extract<Session, { phase: "planning" }>).view;
}

/** A store already planning turn 2 as the Republic, as an online game's first view would leave it. */
export function plannedStore(): ReturnType<typeof testStore> {
  const scenario = spain();
  const republic = faction("republic");
  const game = {
    assignments: {
      [faction("north")]: "computer" as const,
      [republic]: "local-human" as const,
      [faction("south")]: "computer" as const
    },
    gameId: testGame,
    history: [],
    ready: [],
    scenarioId: spainId,
    state: { ...initialGameState(scenario), turnNumber: 2 }
  };
  const session: Session = { draft: emptyDraft, factionId: republic, game, phase: "planning" };
  return testStore({ game: { session } });
}

/** Attaches the online client and tells the screens a game, as opening it from the lobby does. */
export function Attach({ game, remote }: { readonly game: OnlineGame; readonly remote: Remote }): JSX.Element | null {
  const { attach, report } = useOnline();
  useEffect(() => {
    attach(remote);
    report(game);
  }, [attach, game, remote, report]);
  return null;
}
