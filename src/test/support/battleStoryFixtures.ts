import type {
  BattleStoryOutcome,
  Clause,
  DiplomacyState,
  FactionId,
  GameState,
  Scenario,
  TerritoryId,
  TurnResolutionResult
} from "../../main/engine/types";
import { withoutStart } from "../ai/diplomacy/support";
import { type ArmySpec, battlefield, faction, loadedDice, move, play, spainM2, territory } from "./support";

/**
 * Real turns of a battle with several sides, resolved by the engine with loaded dice: North holds
 * La Rioja, the Republic attacks from the Pais Vasco and the South from Castilla y Leon.
 */

export const republic = faction("republic");
export const north = faction("north");
export const south = faction("south");
export const rioja = territory("la-rioja");

const regiment = (id: string, side: string, where: string, extra: Partial<ArmySpec> = {}): ArmySpec => ({
  faction: side,
  id,
  territory: where,
  type: "infantry-regiment",
  ...extra
});
const pair = (a: FactionId, b: FactionId): readonly [FactionId, FactionId] => (a < b ? [a, b] : [b, a]);

/** Every pair of sides formally at war: attackers split the defence. */
export const everyoneAtWar: DiplomacyState = {
  drafts: [],
  next: {},
  treaties: [],
  wars: [pair(north, republic), pair(north, south), pair(republic, south)]
};

/** Military Access from `from` to `to` in `places`, in force from `signedTurn`. */
export const access = (
  from: FactionId,
  to: FactionId,
  places: readonly TerritoryId[],
  signedTurn = 0
): DiplomacyState["treaties"][number] => ({
  author: from,
  clauses: [{ from, territoryIds: places, to, type: "passage" } satisfies Clause],
  endTurn: 20,
  id: `${from}-t1`,
  parties: [from, to],
  signedTurn
});

export function rioja3(
  rep: number,
  sou: number,
  diplomacy?: DiplomacyState
): { readonly scenario: Scenario; readonly state: GameState } {
  // Spain now starts with every pair at war; these turns set their own diplomacy, at peace unless given.
  return battlefield(
    withoutStart(spainM2()),
    [
      regiment("n1", "north", "la-rioja"),
      ...Array.from({ length: rep }, (_, index) => regiment(`r${String(index + 1)}`, "republic", "pais-vasco")),
      ...Array.from({ length: sou }, (_, index) => regiment(`s${String(index + 1)}`, "south", "castilla-y-leon"))
    ],
    { state: diplomacy === undefined ? {} : { diplomacy } }
  );
}

export const attacks = (rep: number, sou: number) => [
  ...Array.from({ length: rep }, (_, index) => move("republic", `r${String(index + 1)}`, "pais-vasco", "la-rioja")),
  ...Array.from({ length: sou }, (_, index) => move("south", `s${String(index + 1)}`, "castilla-y-leon", "la-rioja"))
];

export interface Played {
  readonly result: TurnResolutionResult;
  readonly scenario: Scenario;
  readonly state: GameState;
}

/** A turn at La Rioja: the Republic's `rep` and the South's `sou` regiments attack North's one, with the dice loaded. */
export function turnAt(rep: number, sou: number, dice: readonly number[], diplomacy?: DiplomacyState): Played {
  const { scenario, state } = rioja3(rep, sou, diplomacy);
  return { result: play(scenario, state, attacks(rep, sou), loadedDice(dice)), scenario, state };
}

export function storyOf(result: TurnResolutionResult): BattleStoryOutcome {
  const found = result.outcomes.find((outcome): outcome is BattleStoryOutcome => outcome.kind === "battle-story");
  if (found === undefined) throw new Error("Expected a battle story.");
  return found;
}

/** The next turn's board: the game layer counts the turns. */
export const next = (result: TurnResolutionResult): GameState => ({
  ...result.finalState,
  turnNumber: result.finalState.turnNumber + 1
});
