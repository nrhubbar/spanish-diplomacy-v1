import type { ScenarioId } from "../../main/engine/types";
import { bundledScenarios } from "../turn/scenarios";
import type { Deps } from "./types";

/** The shipped scenarios by id (the turn service's bundled rules, so both Lambdas play the same data), or nothing for an id we do not have. */
export function shippedScenarios(): Deps["scenarios"] {
  const bundled = bundledScenarios();
  return (id) => {
    try {
      return bundled(id as ScenarioId);
    } catch {
      return undefined;
    }
  };
}
