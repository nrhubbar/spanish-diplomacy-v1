import { Ledger } from "../../main/engine/diplomacy/trust";
import type {
  Clause,
  DiplomacyRules,
  DiplomacyState,
  FactionId,
  TerritoryId,
  Treaty,
  TreatyDraft
} from "../../main/engine/types";

/** The worst case of what diplomacy saves with a game, built to every limit the block sets. */
export function worstDiplomacy(rules: DiplomacyRules, sides: readonly FactionId[]): DiplomacyState {
  const { limits } = rules;
  const territory = (n: number): TerritoryId => `a-territory-with-a-long-name-${String(n)}` as TerritoryId;
  const clauseAt = (n: number, from: FactionId, to: FactionId): Clause => ({
    from,
    to,
    territoryIds: Array.from({ length: limits.maxPassageTerritories }, (_, k) => territory(n + k)),
    type: "passage"
  });
  const filled = (parties: readonly FactionId[], cap: number): Clause[] => {
    const clauses: Clause[] = [];
    while (
      clauses.length < limits.maxClauses &&
      JSON.stringify({
        clauses: [...clauses, clauseAt(clauses.length, parties[0] as FactionId, parties[1] as FactionId)],
        parties
      }).length <= cap
    )
      clauses.push(clauseAt(clauses.length, parties[0] as FactionId, parties[1] as FactionId));
    return clauses;
  };
  const treaties: Treaty[] = [];
  const reach = Math.min(Math.floor(limits.maxTreatiesPerSide / 2), sides.length - 1);
  sides.forEach((side, n) => {
    for (let step = 1; step <= reach; step += 1) {
      const other = sides[(n + step) % sides.length] as FactionId;
      const parties = [side, other];
      treaties.push({
        author: side,
        clauses: filled(parties, Math.floor(limits.maxTreatyBytes / (2 * reach))),
        endTurn: 99,
        id: `${side}-${String(step)}`,
        parties,
        signedTurn: 30
      });
    }
  });
  const drafts: TreatyDraft[] = sides.flatMap((author) =>
    Array.from({ length: limits.maxOpenDrafts }, (_, k): TreatyDraft => {
      const parties = sides.slice(0, limits.maxParties);
      return {
        author,
        clauses: filled(parties, Math.floor(limits.maxDraftBytes / limits.maxOpenDrafts) - 80),
        id: `${author}-${String(k)}`,
        lifetime: limits.maxLifetime,
        marks: Object.fromEntries(parties.map((party) => [party, "signed" as const])),
        parties,
        revision: 99
      };
    })
  );
  const pacts = sides.flatMap((side, n) =>
    Array.from({ length: Math.floor(limits.maxPacts / 2) }, (_, k) => {
      const other = sides[(n + k + 1) % sides.length] as FactionId;
      return {
        endTurn: 99,
        id: `pact-${side}-${String(k)}`,
        members: [side, other],
        notices: [{ by: side, turn: 30 }],
        owed: [{ by: side, due: 31, for: other, vs: side }],
        signedTurn: 30,
        treatyId: `${side}-${String(k)}`,
        type: "defensive" as const
      };
    })
  );
  const ledger = new Ledger(rules.trust, undefined);
  for (let turnNumber = 1; turnNumber <= 40; turnNumber += 1) {
    sides.forEach((truster, n) => {
      sides.forEach((trusted, m) => {
        if (truster !== trusted) ledger.add(truster, trusted, ((n + m + turnNumber) % 9) - 4);
      });
      const other = sides[(n + turnNumber) % sides.length] as FactionId;
      ledger.note({
        breach: "attacked",
        change: -40,
        from: other,
        kind: "broke",
        ref: `t${String(turnNumber)}.0`,
        to: truster,
        turn: turnNumber
      });
    });
  }
  const wars = sides.flatMap((a, n) => sides.slice(n + 1).map((b) => [a, b] as const));
  const intents = sides.flatMap((by) =>
    Array.from({ length: limits.maxTreatiesPerSide + limits.maxPacts }, (_, k) => ({
      by,
      how: "notice" as const,
      id: `${by}-${String(k)}`
    }))
  );
  const next = Object.fromEntries(sides.map((side) => [side, 999]));
  const state: DiplomacyState = {
    drafts,
    intents,
    next,
    pacts,
    treaties,
    trust: ledger.close() as NonNullable<ReturnType<Ledger["close"]>>,
    wars
  };
  return { ...state, salt: "0123456789abcdef".repeat(4) };
}
