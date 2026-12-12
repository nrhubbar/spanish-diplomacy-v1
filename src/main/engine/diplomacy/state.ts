import { omit } from "../objects";
import { sha256 } from "../sha256";
import type { Clause, DiplomacyState, FactionId, GameState, Treaty } from "../types";

/** The diplomacy part of a state, empty when it has none. */
export function diplomacyOf(state: Pick<GameState, "diplomacy">): DiplomacyState {
  return state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
}

/** The optional lists and records of a diplomacy state, which are left out while they hold nothing. */
const optional = ["caseRequests", "cases", "crises", "intents", "pacts", "salt", "trust", "wars"] as const;

const isUnused = (value: unknown): boolean => value === undefined || (Array.isArray(value) && value.length === 0);

/** The state with its diplomacy replaced; an empty one is not kept, so a game that never uses it stays as it was. */
export function withDiplomacy<State extends Pick<GameState, "diplomacy">>(
  state: State,
  diplomacy: DiplomacyState
): State {
  const rest = omit(state, "diplomacy");
  const unused = optional.filter((name) => isUnused(diplomacy[name]));
  const kept: DiplomacyState = omit(diplomacy, ...unused);
  const empty =
    kept.drafts.length === 0 &&
    kept.treaties.length === 0 &&
    Object.keys(kept.next).length === 0 &&
    unused.length === optional.length;
  return (empty ? rest : { ...rest, diplomacy: kept }) as State;
}

/** Whether a treaty is in force for the orders of a turn: from the turn after it was signed to its end turn. */
export function isActive(treaty: Pick<Treaty, "endTurn" | "signedTurn">, turnNumber: number): boolean {
  return treaty.signedTurn < turnNumber && turnNumber <= treaty.endTurn;
}

/** The factions a clause names, once each. */
export function clauseFactions(clause: Clause): readonly FactionId[] {
  switch (clause.type) {
    case "transfer":
    case "hand-ground":
    case "give-item":
    case "passage":
    case "subsidy":
      return [clause.from, clause.to];
    case "trade-agreement":
      return [clause.a, clause.b];
    case "non-aggression":
      return clause.members;
    case "joint-attack":
      return clause.attackers;
    case "act-for-me":
      return [clause.payer, clause.actor];
    case "leave-pact":
      return [clause.party];
    case "open-books":
      return [clause.viewer, clause.shown];
  }
}

/** The bytes a draft's or treaty's terms take in the saved game. */
export function termsSize(terms: {
  readonly clauses: readonly Clause[];
  readonly lifetime?: number;
  readonly parties: readonly FactionId[];
}): number {
  return JSON.stringify({ clauses: terms.clauses, parties: terms.parties }).length;
}

/** The factions a clause names that a viewer who is not a party may read about: those in the public clauses. */
export function publicSides(clauses: readonly Clause[], parties: readonly FactionId[]): readonly FactionId[] {
  const named = new Set(clauses.filter((clause) => clause.secret !== true).flatMap(clauseFactions));
  return parties.filter((id) => named.has(id));
}

/**
 * A short name that says nothing of what it names: an id that carries an author's name must not
 * reach a side that is not told the author. It is salted with the game's private `salt`, so it
 * cannot be worked back by hashing guesses such as "republic-t1.0".
 */
export const opaque = (salt: string | undefined, id: string): string =>
  `r${sha256(`${salt ?? ""}|${id}`).slice(0, 12)}`;

/** Turns of a treaty still to run, counting this one. */
export const turnsLeft = (treaty: Pick<Treaty, "endTurn">, state: Pick<GameState, "turnNumber">): number =>
  Math.max(0, treaty.endTurn - state.turnNumber + 1);
