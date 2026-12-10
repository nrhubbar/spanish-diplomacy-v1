import type { Scenarios } from "../app/ports";
import { loadRules } from "../../main/scenarios/loader";
import { scenarioFiles } from "./scenarioFiles";

/**
 * The scenario rules the server plays on, loaded without maps or art (`loadRules`), each on first
 * use. Versions are the fingerprints the app computes, so a record's `scenarioVersion` matches. An
 * id the server does not ship is nothing: the caller decides what that means (a refused request,
 * a game stopped for good). A shipped document that does not load is a broken build, and throws.
 */
export function shippedScenarios(): Scenarios {
  const loaded = new Map<string, NonNullable<ReturnType<Scenarios>>>();
  return (id) => {
    const known = loaded.get(id);
    if (known !== undefined) return known;
    const file = Object.hasOwn(scenarioFiles, id) ? scenarioFiles[id] : undefined;
    if (file === undefined) return undefined;
    const rules = loadRules({ scenarioDocument: file.document, scenarioPath: file.path });
    loaded.set(id, rules);
    return rules;
  };
}
