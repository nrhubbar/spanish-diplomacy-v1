import { render } from "@testing-library/react";
import type { JSX, ReactNode } from "react";
import type { UnknownAction } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { initialGameState } from "../../../main/engine/resolution";
import type { FactionId, GameState, Order, Scenario, ScenarioId } from "../../../main/engine/types";
import type { PlanningSession } from "../../../main/state/planning";
import { planFromOrders } from "../../../main/state/planning/plan";
import type { Session } from "../../../main/state/session";
import type { GameClient } from "../../../main/game/client";
import { GameClientContext, useSession } from "../../../main/hooks";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import { createAppStore } from "../../../main/state/store";
import { asksRefused, recordOf, shippedRegistry, spainId, testGame, testHost } from "../../support/support";

/** Shipped Spain 1936, with its diplomacy block: the Republic (a person) and two computer sides. */
export const spainFull: Scenario = shippedRegistry().require(spainId).scenario;
export const republic = "republic" as FactionId;
export const north = "north" as FactionId;
export const south = "south" as FactionId;

export const started = (change: (state: GameState) => GameState = (state) => state): GameState =>
  change(initialGameState(spainFull));

export const withFunds = (state: GameState, factionId: FactionId, funds: number): GameState => ({
  ...state,
  treasuries: { ...state.treasuries, [factionId]: { ...state.treasuries[factionId], funds } }
});

/** A store with the Republic planning this state's turn, the others computers. */
export function planningStore(
  state: GameState = started(),
  orders: readonly Order[] = [],
  ready: readonly FactionId[] = [],
  people: readonly FactionId[] = []
) {
  const game = {
    assignments: {
      [north]: people.includes(north) ? ("local-human" as const) : ("computer" as const),
      [republic]: "local-human" as const,
      [south]: people.includes(south) ? ("local-human" as const) : ("computer" as const)
    },
    gameId: testGame,
    history: [],
    ready,
    scenarioId: spainId,
    state
  };
  const session: Session = {
    draft: { cursor: {}, plan: planFromOrders(orders) },
    factionId: republic,
    game,
    phase: "planning"
  };
  return storeFor(session);
}

/** A store whose host holds this planning session's game, and answers "what would they say?" for the seat that is open. */
function storeFor(session: Extract<Session, { readonly phase: "planning" }>) {
  const registry = shippedRegistry();
  const client = testHost(registry);
  client.adopt(recordOf(session, registry.require(session.game.scenarioId).scenario), session.factionId);
  const store = createAppStore({ client, registry, preloadedState: { game: { session } } });
  hosts.set(store, client);
  return store;
}

/** Each store's host, which answers "what would they say?" for the seat that is open. */
const hosts = new WeakMap<object, GameClient>();
/** A test's own answer in place of the host's; `{ advise: undefined }`: no client at all. */
let replaced: { readonly advise: GameClient["advise"] | undefined } | undefined;

/** Answers "what would they say?" this way until the screen is reset; undefined: nothing answers (no seat is open). */
export function adviseWith(advise: GameClient["advise"] | undefined): void {
  replaced = { advise };
}

function clientFor(store: object): GameClient | undefined {
  const host = hosts.get(store);
  if (replaced === undefined) return host;
  const { advise } = replaced;
  const quiet = { send: () => undefined, subscribe: () => () => undefined };
  return advise === undefined ? undefined : { ...asksRefused, ...quiet, ...host, advise };
}

export const sessionOf = (store: ReturnType<typeof planningStore>): PlanningSession =>
  store.getState().game.session as PlanningSession;

/** The tree as the app draws it: the store, and the client a screen asks directly. */
export function withStore(store: ReturnType<typeof planningStore>, ui: ReactNode): JSX.Element {
  return (
    <Provider store={store}>
      <GameClientContext value={clientFor(store)}>{ui}</GameClientContext>
    </Provider>
  );
}

/** The store last drawn, for `toScreen`. */
let shown: ReturnType<typeof planningStore> | undefined;

export function inStore(store: ReturnType<typeof planningStore>, ui: ReactNode) {
  shown = store;
  return render(withStore(store, ui));
}

/** Sends an action to the store last drawn (a report's link opening a side's card, say). */
export function toScreen(action: UnknownAction): void {
  if (shown === undefined) throw new Error("Nothing is drawn.");
  shown.dispatch(action);
}

/** Each test starts with its own store; only a test's own answer to "what would they say?" is forgotten. */
export function resetScreen(): void {
  replaced = undefined;
  shown = undefined;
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
  const assignments = Object.fromEntries(
    europe.factions.map((faction) => [
      faction.id,
      faction.id === france ? ("local-human" as const) : ("computer" as const)
    ])
  );
  const game = { assignments, gameId: testGame, history: [], ready: [], scenarioId: europeId, state };
  const session: Session = {
    draft: { cursor: {}, plan: planFromOrders([]) },
    factionId: france,
    game,
    phase: "planning"
  };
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
