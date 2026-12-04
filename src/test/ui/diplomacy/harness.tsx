import { render } from "@testing-library/react";
import type { JSX, ReactNode } from "react";
import { Provider } from "react-redux";
import { initialGameState } from "../../../main/engine/resolution";
import type { FactionId, GameState, Order, Scenario, ScenarioId } from "../../../main/engine/types";
import { resetBuild } from "../../../main/screens/diplomacy/builderStore";
import { resetDiplomacy } from "../../../main/screens/diplomacy/nav";
import { resetWorldTab } from "../../../main/screens/shell/worldTab";
import type { PlanningSession } from "../../../main/state/planning";
import { planFromOrders } from "../../../main/state/planning/plan";
import type { Session } from "../../../main/state/session";
import { useSession } from "../../../main/hooks";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import { provideAdvice } from "../../../main/game/adviceSeam";
import { createAppStore } from "../../../main/state/store";
import { recordOf, shippedRegistry, spainId, testGame, testHost } from "../../support";

/** Shipped Spain 1936, with its diplomacy block: the Republic (a person) and two computer sides. */
export const spainFull: Scenario = shippedRegistry().require(spainId).scenario;
export const republic = "republic" as FactionId;
export const north = "north" as FactionId;
export const south = "south" as FactionId;

export const started = (change: (state: GameState) => GameState = (state) => state): GameState => change(initialGameState(spainFull));

export const withFunds = (state: GameState, factionId: FactionId, funds: number): GameState => ({ ...state, treasuries: { ...state.treasuries, [factionId]: { ...state.treasuries[factionId], funds } } });

/** A store with the Republic planning this state's turn, the others computers. */
export function planningStore(state: GameState = started(), orders: readonly Order[] = [], ready: readonly FactionId[] = [], people: readonly FactionId[] = []) {
  const game = {
    assignments: { [north]: people.includes(north) ? "local-human" as const : "computer" as const, [republic]: "local-human" as const, [south]: people.includes(south) ? "local-human" as const : "computer" as const },
    gameId: testGame,
    history: [],
    ready,
    scenarioId: spainId,
    state
  };
  const session: Session = { draft: { cursor: {}, plan: planFromOrders(orders) }, factionId: republic, game, phase: "planning" };
  return storeFor(session);
}

/** A store whose host holds this planning session's game, and answers "what would they say?" for the seat that is open. */
function storeFor(session: Extract<Session, { readonly phase: "planning" }>) {
  const registry = shippedRegistry();
  const client = testHost(registry);
  client.adopt(recordOf(session, registry.require(session.game.scenarioId).scenario), session.factionId);
  provideAdvice(client.advise);
  return createAppStore({ client, registry, preloadedState: { game: { session } } });
}

export const sessionOf = (store: ReturnType<typeof planningStore>): PlanningSession => store.getState().game.session as PlanningSession;

export function inStore(store: ReturnType<typeof planningStore>, ui: ReactNode) {
  return render(<Provider store={store}>{ui}</Provider>);
}

export function resetScreen(): void {
  resetBuild();
  resetDiplomacy();
  resetWorldTab();
}

/** The Diplomacy tab as World draws it: reading the board from the session, so it follows what the host answers. */
export function Live(): JSX.Element {
  const session = useSession();
  if (session.phase !== "planning") throw new Error("not planning");
  return <DiplomacyScreen scenario={spainFull} state={session.game.state} viewer={republic} />;
}

/** Europe 1805: 22 sides, France played by a person. */
export const europeId = "third-coalition-1805" as ScenarioId;
export const europe: Scenario = shippedRegistry().require(europeId).scenario;
export const france = "france" as FactionId;

export function europeStore(state: GameState = initialGameState(europe)) {
  const assignments = Object.fromEntries(europe.factions.map((faction) => [faction.id, faction.id === france ? "local-human" as const : "computer" as const]));
  const game = { assignments, gameId: testGame, history: [], ready: [], scenarioId: europeId, state };
  const session: Session = { draft: { cursor: {}, plan: planFromOrders([]) }, factionId: france, game, phase: "planning" };
  return storeFor(session);
}

export function LiveEurope(): JSX.Element {
  const session = useSession();
  if (session.phase !== "planning") throw new Error("not planning");
  return <DiplomacyScreen scenario={europe} state={session.game.state} viewer={france} />;
}

/** The Diplomacy tab for another reading of the same scenario (one with a block taken away). */
export function LiveWith({ scenario }: { readonly scenario: Scenario }): JSX.Element {
  const session = useSession();
  if (session.phase !== "planning") throw new Error("not planning");
  return <DiplomacyScreen scenario={scenario} state={session.game.state} viewer={republic} />;
}
