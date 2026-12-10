import { manifestHooks } from "../manifest/hooks";
import { manifestMorale, manifestReveal, manifestTraining } from "../manifest/phases";
import type { TurnModule } from "../modules";

/**
 * Manifesting is not a rule area: a scenario with a `manifest` block runs it after the area
 * modules in each step, and its hooks answer after theirs.
 */
export function manifestModule(): TurnModule {
  return {
    hooks: manifestHooks,
    id: "manifest",
    steps: { morale: manifestMorale, reveal: manifestReveal, training: manifestTraining }
  };
}
