import { airHooks } from "../air/hooks";
import { expireAirEffects, landAircraft } from "../air/landing";
import { validateAirMission } from "../air/validation";
import { flyAirMissions, setAside } from "../air/missions";
import type { AirScratch } from "../air/scratch";
import type { RuleModule } from "../modules";

declare module "../phases/draft" {
  interface TurnScratch {
    /** The air area's turn-only data (`air/scratch.ts`). */
    readonly air?: AirScratch;
  }
}

/**
 * The air area's modules:
 * - step 1: aircraft set aside from the ground steps;
 * - step 2: recon, interception, raids, and bombers assigned to battle support;
 * - step 5: support reaches the battles through the `combatModifiers` hook;
 * - step 9: the air battles and support told, aircraft back on the board or rebased;
 * - step 11: raid cuts (through the `incomeDelta` hook) and recon reveals expire.
 */
export const airModules: readonly RuleModule[] = [
  { area: "air", blocks: [], id: "none", steps: {} },
  {
    area: "air",
    blocks: ["air"],
    hooks: {
      ...airHooks,
      validateOrder: {
        "air-mission": ({ order, scenario, state }) => validateAirMission(scenario, state, order)
      }
    },
    id: "missions",
    steps: { air: flyAirMissions, income: expireAirEffects, morale: landAircraft, reveal: setAside }
  }
];
