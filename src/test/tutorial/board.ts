import { initialGameState } from "../../main/engine/resolution";
import type { FactionId, GameState, Order, ResourceId, TerritoryId } from "../../main/engine/types";
import { courseOf } from "../../main/tutorial/course";
import { goalPlaces } from "../../main/tutorial/goal";
import type { Context, Observation } from "../../main/tutorial/machine";
import { tutorialScenarioId } from "../../main/tutorial/eligibility";
import { faction, shippedRegistry, territory } from "../support/support";

/** Boards of the tutorial scenario for the guide's tests: the opening, edited by turn, treasury, treaties and cities. */
export const scenario = shippedRegistry().require(tutorialScenarioId as never).scenario;
export const opening = initialGameState(scenario);
export const republic = faction("republic");
export const north = faction("north");
export const manpower = "manpower" as ResourceId;

export const quiet: Observation = { battles: 0, card: "none", choosing: false, plan: [], scene: "planning", ticked: 0 };

/** What the guide knows of a board, for a side (the Republic unless said). */
export function contextOf(state: GameState = opening, side: FactionId = republic): Context {
  const goal = goalPlaces(scenario, side);
  return { course: courseOf(scenario, state, side, goal.territories), factionId: side, goal, scenario, state };
}

/** The opening on a later turn. */
export const onTurn = (turnNumber: number, state: GameState = opening): GameState => ({ ...state, turnNumber });

/** The Republic's Manpower set to an amount. */
export const withManpower = (amount: number, state: GameState = opening): GameState => ({
  ...state,
  treasuries: { ...state.treasuries, [republic]: { ...state.treasuries[republic], [manpower]: amount } }
});

/** A peace between the Republic and the North, in force (signed before the turn), and their war over. */
export function atPeace(state: GameState): GameState {
  return {
    ...state,
    diplomacy: {
      drafts: [],
      next: {},
      treaties: [
        {
          author: republic,
          clauses: [{ members: [republic, north], type: "non-aggression" }],
          endTurn: 20,
          id: "peace-1",
          parties: [republic, north],
          signedTurn: 1
        }
      ],
      wars: (state.diplomacy?.wars ?? []).filter((pair) => !(pair.includes(republic) && pair.includes(north)))
    }
  };
}

/** The Republic holds both goal cities. */
export function holdingGoal(state: GameState): GameState {
  return {
    ...state,
    cityControl: {
      ...state.cityControl,
      ...Object.fromEntries(goalPlaces(scenario, republic).cities.map((id) => [id, republic]))
    }
  };
}

export const madrid = territory("madrid");
export const andalucia = territory("andalucia");
export const unitAt = (place: TerritoryId, state: GameState = opening) =>
  Object.values(state.units).find((unit) => unit.factionId === republic && unit.territoryId === place)!.id;
export const moveFrom = (from: TerritoryId, to: TerritoryId): Order => ({
  factionId: republic,
  from,
  kind: "move",
  to,
  unitId: unitAt(from)
});
