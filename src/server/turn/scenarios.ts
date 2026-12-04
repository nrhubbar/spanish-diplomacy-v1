import type { ScenarioId } from "../../main/engine/types";
import { loadRules } from "../../main/scenarios/loader";
import spain from "../../scenarios/spanish-civil-war-1936/scenario.json";
import coalition from "../../scenarios/third-coalition-1805/scenario.json";
import type { TurnDeps } from "./resolve";

/**
 * The scenario rules a Lambda plays on, loaded without maps or art (`loadRules`). Imported by name
 * because a Lambda bundle has no Vite glob: a new scenario folder is added here too. Versions are
 * the fingerprints the app computes, so a record's `scenarioVersion` matches.
 */
const documents: Readonly<Record<string, { readonly document: unknown; readonly path: string }>> = {
  "spanish-civil-war-1936": { document: spain, path: "src/scenarios/spanish-civil-war-1936/scenario.json" },
  "third-coalition-1805": { document: coalition, path: "src/scenarios/third-coalition-1805/scenario.json" }
};

export function bundledScenarios(): TurnDeps["scenarios"] {
  const loaded = new Map<string, ReturnType<TurnDeps["scenarios"]>>();
  return (id: ScenarioId) => {
    const known = loaded.get(id);
    if (known !== undefined) return known;
    const source = Object.hasOwn(documents, id) ? documents[id] : undefined;
    if (source === undefined) throw new Error(`Unknown scenario "${id}".`);
    const rules = loadRules({ scenarioDocument: source.document, scenarioPath: source.path });
    loaded.set(id, rules);
    return rules;
  };
}
