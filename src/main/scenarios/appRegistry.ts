import type { PackageSources, ScenarioRegistry } from "./registry";
import { loadBuiltInRegistry } from "./lazySources";

/**
 * The scenarios this build plays: the built-in packages, and in the e2e build mode the test
 * fixtures too. The game loads them once (`install.ts`), and each planning worker its own copy
 * (`planWorker.ts`), so both play the same data.
 */
export async function loadAppRegistry(): Promise<ScenarioRegistry> {
  // Test fixtures register only in the e2e build mode; this branch is removed from production builds.
  const extraSources: PackageSources[] =
    import.meta.env.MODE === "e2e"
      ? [(await import("../../test/fixtures/scenarios/fixtureSources")).fixtureSources]
      : [];
  return loadBuiltInRegistry(...extraSources);
}
