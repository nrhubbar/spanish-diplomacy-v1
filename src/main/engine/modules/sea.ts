import type { TurnModule } from "../modules";
import { atSeaModifiers, fightAtSea } from "../sea/battles";
import { sinkShipsInLostPorts } from "../sea/ports";

/**
 * The sea's part of the turn, in a scenario with sea zones: battles at sea after the land
 * battles (`sea/battles.ts`), and ships lost with their port once the ground has changed hands
 * (`sea/ports.ts`). Moving at sea is the movement module's (`movement/voyage.ts`).
 */
export function seaModule(): TurnModule {
  return {
    hooks: { combatModifiers: atSeaModifiers },
    id: "sea",
    steps: { control: sinkShipsInLostPorts, standing: fightAtSea }
  };
}
