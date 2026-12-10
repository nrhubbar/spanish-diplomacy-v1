import type { DiplomacyStart, FactionId, ResourceId, StartClause, TerritoryId } from "../../engine/types";
import type { ScenarioDocument } from "../schema/scenarioSchema";

type StartDocument = NonNullable<NonNullable<ScenarioDocument["diplomacy"]>["start"]>;
type StartClauseDocument = StartDocument["treaties"][number]["clauses"][number];

const side = (id: string): FactionId => id as FactionId;

/** One starting clause in the engine's shape: the data's `@type` is the clause's `type`. Starting clauses are public (the loader refuses `secret`). */
function startClause(clause: StartClauseDocument): StartClause {
  switch (clause.kind) {
    case "non-aggression":
      return {
        members: clause.members.map(side),
        ...(clause.pact === undefined ? {} : { pact: clause.pact }),
        type: "non-aggression"
      };
    case "subsidy":
      return {
        amount: clause.amount,
        from: side(clause.from),
        resourceId: clause.resourceId as ResourceId,
        to: side(clause.to),
        type: "subsidy"
      };
    case "passage":
      return {
        from: side(clause.from),
        territoryIds: clause.territoryIds.map((id) => id as TerritoryId),
        to: side(clause.to),
        type: "passage"
      };
    case "trade-agreement":
      return { a: side(clause.a), b: side(clause.b), type: "trade-agreement" };
    case "open-books":
      return { shown: side(clause.shown), type: "open-books", viewer: side(clause.viewer) };
  }
}

/** The scenario's starting wars and treaties, as the engine reads them. */
export function indexStart(start: StartDocument): DiplomacyStart {
  return {
    treaties: start.treaties.map((treaty) => ({
      clauses: treaty.clauses.map(startClause),
      endTurn: treaty.endTurn,
      id: treaty.id,
      parties: treaty.parties.map(side)
    })),
    wars: start.wars.map(({ between: [a, b] }) => [side(a), side(b)] as const)
  };
}
