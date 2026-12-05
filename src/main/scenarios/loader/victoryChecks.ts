import type { ScenarioDocument } from "../schema/scenarioSchema";
import type { Issues } from "./issues";
import { checkCondition, conditionKnown } from "./manifestChecks";

/** A goal's conditions as the parser leaves them: `{kind, ...data}`. */
interface Cond { readonly kind: string; readonly of?: readonly unknown[]; readonly [key: string]: unknown }

/**
 * Goals (decision 31), G1 and G2: each belongs to a faction of the scenario, every id its
 * conditions name resolves, a condition about another side does not name the goal's own side,
 * and a diplomacy condition has a diplomacy block that allows it.
 */
export function checkGoals(document: ScenarioDocument, issues: Issues): void {
  const known = conditionKnown(document);
  for (const [factionId, goal] of Object.entries(document.victory.goals ?? {})) {
    const path = `victory.goals.${factionId}`;
    issues.ref("victory.goals", factionId, known.factions, "faction");
    const leaves = (goal.requires as readonly Cond[]).flatMap((cond) => (cond.kind === "any-of" ? ((cond.of ?? []) as readonly Cond[]) : [cond]));
    for (const leaf of leaves) {
      checkCondition(leaf as never, `${path}.requires`, issues, known);
      const other = leaf["faction"] ?? leaf["with"];
      if (other === factionId) issues.add(`${path}.requires: "${leaf.kind}" names the goal's own side; it is about another side (G1)`);
    }
  }
}
