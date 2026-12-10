import type { Breach, DiplomacyTurnOutcome, FactionId, GameState, PactRecord, Treaty } from "../types";
import { diplomacyOf, opaque, withDiplomacy } from "./state";
import { atWar, warPair } from "./trust";

/**
 * Pacts as groups. A non-aggression clause forms a pact of its type (plain, coalition
 * or defensive), or joins an existing one when it names it; a joint-attack clause forms an
 * aggression pact for its attackers. The pact is one record for its members, with the treaty that
 * formed it and an end turn. A pact id is a hash of its treaty's id and the clause's place: it says
 * nothing of the treaty's author, and a side that is not in the pact cannot guess it.
 */

/** Pacts a faction is a member of. */
export const pactsOf = (state: Pick<GameState, "diplomacy">, factionId: FactionId): readonly PactRecord[] =>
  (state.diplomacy?.pacts ?? []).filter((pact) => pact.members.includes(factionId));

/** The board with the pacts a signed treaty's clauses form or join, and the outcomes that say so. */
export function formPacts(
  board: GameState,
  treaty: Treaty
): { readonly board: GameState; readonly outcomes: readonly DiplomacyTurnOutcome[] } {
  const outcomes: DiplomacyTurnOutcome[] = [];
  let current = diplomacyOf(board);
  const secret = (flag: true | undefined): { readonly secret?: true } => (flag === true ? { secret: true } : {});
  treaty.clauses.forEach((clause, index) => {
    const id = opaque(current.salt, `${treaty.id}.${String(index)}`);
    if (clause.type === "non-aggression" && clause.pactId !== undefined) {
      const pact = current.pacts?.find((candidate) => candidate.id === clause.pactId);
      if (pact === undefined) return;
      const joined = clause.members.filter((member) => !pact.members.includes(member));
      const members = [...pact.members, ...joined];
      current = {
        ...current,
        pacts: (current.pacts ?? []).map((candidate) =>
          candidate.id === pact.id ? { ...candidate, members } : candidate
        )
      };
      outcomes.push({
        endTurn: pact.endTurn,
        joined,
        kind: "pact-formed",
        members,
        pactId: pact.id,
        pactType: pact.type,
        ...secret(pact.secret)
      });
      return;
    }
    const record: PactRecord | undefined =
      clause.type === "non-aggression"
        ? {
            endTurn: treaty.endTurn,
            id,
            members: clause.members,
            ...secret(clause.secret),
            signedTurn: treaty.signedTurn,
            treatyId: treaty.id,
            type: clause.pact ?? "non-aggression"
          }
        : clause.type === "joint-attack"
          ? {
              endTurn: treaty.endTurn,
              id,
              members: clause.attackers,
              ...secret(clause.secret),
              signedTurn: treaty.signedTurn,
              target: { territoryId: clause.territoryId, turn: clause.turn },
              treatyId: treaty.id,
              type: "aggression"
            }
          : undefined;
    if (record === undefined) return;
    current = { ...current, pacts: [...(current.pacts ?? []), record] };
    outcomes.push({
      endTurn: record.endTurn,
      kind: "pact-formed",
      members: record.members,
      pactId: id,
      pactType: record.type,
      ...secret(record.secret)
    });
    // A pact between two sides at war is the peace between them.
    if (clause.type === "non-aggression") {
      const peace = (current.wars ?? []).filter(([a, b]) => clause.members.includes(a) && clause.members.includes(b));
      for (const [a, b] of peace) outcomes.push({ between: [a, b], kind: "war-ended" });
      if (peace.length > 0)
        current = {
          ...current,
          wars: (current.wars ?? []).filter(([a, b]) => !peace.some(([x, y]) => x === a && y === b))
        };
    }
  });
  return { board: withDiplomacy(board, current), outcomes };
}

/**
 * The board with war between two sides: every treaty both are parties to ends, and the BREAKER (for
 * an ultimatum, its sender) leaves every pact they share, so one sleeping member cannot be used to
 * dissolve a coalition: a pact closes only if fewer than two members remain. Leaving without
 * notice is a breach against the members left, returned for the income step to charge.
 */
export function declareWar(
  board: GameState,
  breaker: FactionId,
  other: FactionId,
  turn: number
): {
  readonly board: GameState;
  readonly breaches: readonly Breach[];
  readonly outcomes: readonly DiplomacyTurnOutcome[];
} {
  const current = diplomacyOf(board);
  if (atWar(current, breaker, other)) return { board, breaches: [], outcomes: [] };
  const outcomes: DiplomacyTurnOutcome[] = [{ between: warPair(breaker, other), kind: "war-declared" }];
  const breaches: Breach[] = [];
  const both = (members: readonly FactionId[]): boolean => members.includes(breaker) && members.includes(other);
  const kept: PactRecord[] = [];
  for (const pact of current.pacts ?? []) {
    if (!both(pact.members)) {
      kept.push(pact);
      continue;
    }
    const members = pact.members.filter((id) => id !== breaker);
    const flag = pact.secret === true ? { secret: true as const } : {};
    outcomes.push({
      cause: "war",
      kind: "pact-left",
      member: breaker,
      members: pact.members,
      pactId: pact.id,
      ...flag
    });
    breaches.push({ against: members, breaker, kind: "left-without-notice", ref: pact.id, ...flag, turn });
    if (members.length < 2)
      outcomes.push({ cause: "dissolved", kind: "pact-ended", members, pactId: pact.id, ...flag });
    else
      kept.push({
        ...pact,
        members,
        ...(pact.owed === undefined
          ? {}
          : { owed: pact.owed.filter((debt) => debt.by !== breaker && debt.for !== breaker) })
      });
  }
  for (const treaty of current.treaties.filter((candidate) => both(candidate.parties)))
    outcomes.push({ kind: "treaty-ended", parties: treaty.parties, treatyId: treaty.id });
  return {
    board: withDiplomacy(board, {
      ...current,
      pacts: kept,
      treaties: current.treaties.filter((treaty) => !both(treaty.parties)),
      wars: [...(current.wars ?? []), warPair(breaker, other)]
    }),
    breaches,
    outcomes
  };
}
