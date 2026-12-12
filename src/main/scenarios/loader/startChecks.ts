import type { ScenarioDocument } from "../schema/scenarioSchema";
import { idSet, type Issues } from "./issues";

type Start = NonNullable<NonNullable<ScenarioDocument["diplomacy"]>["start"]>;
type StartClause = Start["treaties"][number]["clauses"][number];

/** The sides a starting clause names. */
function sidesOf(clause: StartClause): readonly string[] {
  switch (clause.kind) {
    case "non-aggression":
      return clause.members;
    case "subsidy":
    case "passage":
      return [clause.from, clause.to];
    case "trade-agreement":
      return [clause.a, clause.b];
    case "open-books":
      return [clause.viewer, clause.shown];
  }
}

/**
 * On the document: every side a starting war or treaty names is a faction, no side is at
 * war with itself or listed at war twice with the same side, treaty ids are unique, no clause is
 * secret (the scenario file every player has holds them, so they are public), and every citation
 * resolves. What needs the board (clause rules, limits, sides at war in one treaty) is
 * judged by the engine's own rules once the scenario is indexed (`checkStartingPosition`).
 */
export function checkStart(document: ScenarioDocument, issues: Issues): void {
  const consent = document.diplomacy?.consent;
  if (consent !== undefined) {
    const factions = idSet(document.factions);
    for (const id of Object.keys(consent.turnsByFaction ?? {}))
      issues.ref("diplomacy.consent.turnsByFaction", id, factions, "faction");
    const resources = idSet(document.resources);
    for (const id of Object.keys(consent.cost)) issues.ref("diplomacy.consent.cost", id, resources, "resource");
  }
  const start = document.diplomacy?.start;
  if (start === undefined) return;
  const factions = idSet(document.factions);
  const sources = idSet(document.sources);
  const seen = new Set<string>();
  start.wars.forEach((war, index) => {
    const path = `diplomacy.start.wars[${index}]`;
    const [a, b] = war.between;
    for (const id of war.between) issues.ref(`${path}.between`, id, factions, "faction");
    issues.cited(path, war, sources);
    const key = [a, b].sort().join("|");
    if (a === b) issues.add(`${path}: "${a}" cannot be at war with itself`);
    else if (seen.has(key)) issues.add(`${path}: "${a}" and "${b}" are already listed at war`);
    seen.add(key);
  });
  issues.unique("diplomacy.start.treaties", start.treaties);
  start.treaties.forEach((treaty, index) => {
    const path = `diplomacy.start.treaties[${index}]`;
    for (const id of treaty.parties) issues.ref(`${path}.parties`, id, factions, "faction");
    treaty.clauses.forEach((clause, place) => {
      for (const id of sidesOf(clause)) issues.ref(`${path}.clauses[${place}]`, id, factions, "faction");
      if (clause.secret === true)
        issues.add(
          `${path}.clauses[${place}]: a starting clause cannot be secret: starting treaties are public, because the scenario file every player has holds them`
        );
    });
    issues.cited(path, treaty, sources);
  });
}
