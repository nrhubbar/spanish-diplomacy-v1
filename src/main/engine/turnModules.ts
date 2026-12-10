import type { TurnModule } from "./modules";
import { manifestModule } from "./modules/manifest";
import { treatyModule } from "./modules/treaties";
import type { Scenario } from "./types";

/**
 * Every module that takes part in the turn, in the order each step runs them: the selected rule
 * modules in area order, then Manifesting when the scenario has it, then the treaties. Hooks are
 * collected in the same order.
 */
export function turnModulesOf(scenario: Scenario): readonly TurnModule[] {
  const { manifest, treaties } = extensions();
  return [...scenario.modules, ...(scenario.manifest === undefined ? [] : [manifest]), treaties];
}

let built: { readonly manifest: TurnModule; readonly treaties: TurnModule } | undefined;

/**
 * Built on first use, not when this file loads: the extension modules reach most of the engine,
 * which reaches the hooks, which read this list.
 */
function extensions(): { readonly manifest: TurnModule; readonly treaties: TurnModule } {
  built ??= { manifest: manifestModule(), treaties: treatyModule() };
  return built;
}
