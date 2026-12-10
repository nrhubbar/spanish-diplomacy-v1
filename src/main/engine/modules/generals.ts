import { commandChanges } from "../generals/changes";
import { sackGenerals, validateSack } from "../generals/sack";
import type { RuleModule } from "../modules";

/**
 * The generals area's modules. With a roster:
 * - step 1, after the aircraft are set aside: sackings take effect and the next general is called;
 * - step 5: generals reach the battles through the engine's own combat modifiers;
 * - step 9, after the aircraft have landed: general deaths, rallies, and replacements arriving.
 */
export const generalsModules: readonly RuleModule[] = [
  { area: "generals", blocks: [], id: "none", steps: {} },
  {
    area: "generals",
    blocks: ["generals"],
    hooks: {
      validateOrder: { sack: ({ order, scenario, state }) => validateSack(scenario, state, order) }
    },
    id: "roster",
    steps: { morale: commandChanges, reveal: sackGenerals }
  }
];
