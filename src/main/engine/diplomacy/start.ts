import type { DiplomacyRefusal, FactionId, GameState, Scenario, StartTreaty, Treaty } from "../types";
import { checkClauses } from "./clauses";
import { formPacts } from "./pacts";
import { diplomacyOf, termsSize, withDiplomacy } from "./state";
import { atWar, warPair } from "./trust";

/**
 * The diplomacy a scenario starts with: its wars, and its treaties in force on turn 1 with
 * the pacts they form. A starting treaty counts as signed on turn 0, so it is in force from turn 1
 * (`isActive`), and it is judged by the same clause rules and limits as a treaty signed in play, in
 * the data's order, each on the board the ones before it left. One that breaks a rule is left out
 * and named, so the loader can refuse the scenario.
 *
 * There is no entropy before the first turn, so the game's salt is not drawn yet and the pact ids
 * here are unsalted hashes of `start-<id>`. That hides nothing: the starting treaties are public,
 * because the scenario file every player has holds them, and the loader refuses a secret one.
 */

/** Why a starting treaty cannot be in force: a clause or limit refusal, too many treaties for a side, or parties at war. */
export type StartRefusal =
  | DiplomacyRefusal
  | { readonly code: "too-many-treaties"; readonly factionId: FactionId }
  | { readonly code: "parties-at-war"; readonly between: readonly [FactionId, FactionId] };

export interface StartProblem {
  readonly refusal: StartRefusal;
  /** The data's id of the treaty left out. */
  readonly treatyId: string;
}

/** The treaty in play that a starting treaty becomes. */
export const startTreatyId = (id: string): string => `start-${id}`;

/** What stops a starting treaty from standing on this board, or nothing. */
function refusalOf(scenario: Scenario, board: GameState, entry: StartTreaty): StartRefusal | undefined {
  const rules = scenario.diplomacy as NonNullable<Scenario["diplomacy"]>;
  const { limits } = rules;
  const { clauses, endTurn, parties } = entry;
  if (new Set(parties).size !== parties.length) return { code: "duplicate-party" };
  if (parties.length > limits.maxParties) return { code: "too-many-parties", max: limits.maxParties };
  if (clauses.length > limits.maxClauses) return { code: "too-many-clauses", max: limits.maxClauses };
  if (endTurn > limits.maxLifetime) return { code: "lifetime-out-of-range", max: limits.maxLifetime };
  // A pact between sides at war is the peace between them: the data must say one or the other.
  const diplomacy = diplomacyOf(board);
  for (const [index, a] of parties.entries()) {
    const enemy = parties.slice(index + 1).find((b) => atWar(diplomacy, a, b));
    if (enemy !== undefined) return { between: warPair(a, enemy), code: "parties-at-war" };
  }
  const crowded = parties.find((id) => {
    const mine = diplomacy.treaties.filter((treaty) => treaty.parties.includes(id));
    return (
      mine.length >= limits.maxTreatiesPerSide ||
      mine.reduce((sum, treaty) => sum + termsSize(treaty), termsSize(entry)) > limits.maxTreatyBytes
    );
  });
  if (crowded !== undefined) return { code: "too-many-treaties", factionId: crowded };
  return checkClauses({ lifetime: endTurn, parties, rules, scenario, state: board, viewer: undefined }, clauses);
}

/** The board with the scenario's starting wars and treaties, and the treaties that had to be left out. */
export function startDiplomacy(
  scenario: Scenario,
  board: GameState
): { readonly problems: readonly StartProblem[]; readonly state: GameState } {
  const start = scenario.diplomacy?.start;
  if (start === undefined) return { problems: [], state: board };
  const pairs = start.wars.map(([a, b]) => warPair(a, b));
  const wars = pairs.filter(([a, b], index) => pairs.findIndex(([x, y]) => x === a && y === b) === index);
  let state = withDiplomacy(board, { ...diplomacyOf(board), wars });
  const problems: StartProblem[] = [];
  for (const entry of start.treaties) {
    const refusal = refusalOf(scenario, state, entry);
    if (refusal !== undefined) {
      problems.push({ refusal, treatyId: entry.id });
      continue;
    }
    const treaty: Treaty = {
      author: entry.parties[0] as FactionId,
      clauses: entry.clauses,
      endTurn: entry.endTurn,
      id: startTreatyId(entry.id),
      parties: entry.parties,
      signedTurn: 0
    };
    const diplomacy = diplomacyOf(state);
    state = formPacts(withDiplomacy(state, { ...diplomacy, treaties: [...diplomacy.treaties, treaty] }), treaty).board;
  }
  return { problems, state };
}
