import { type MoveMode, moveModes } from "../../engine/network/reach";
import type { Scenario, UnitTypeDefinition, MoveLeg } from "../../engine/types";
import type { MoveRoute } from "../../engine/movement/routes";

/** The game's own words for the move modes; a scenario may name them its own way (`features.ts`, `moveModeName`). */
export const modeNames: Readonly<Record<MoveMode, string>> = {
  march: "March",
  motor: "Motor",
  rail: "Rail",
  sea: "Sea"
};

/**
 * What a scenario's data actually contains, so every screen can leave out what it has not.
 * Read from the unit types, links and connections, never from the `rules` flags: Europe 1805
 * runs the air module (its generals need it) and has no aircraft at all.
 */
export interface ScenarioFeatures {
  /** A unit type flies (air missions, airfields, anti-air, the air battle). */
  readonly aircraft: boolean;
  /** Buildings a place may have or build. */
  readonly buildings: boolean;
  /** Development tracks (farms, trade and the like) that yield resources. */
  readonly development: boolean;
  /** A unit type is a general (command, rally, sacking). */
  readonly generals: boolean;
  /** Every way an army can move in this scenario, in the engine's order, with the scenario's word for it. */
  readonly moveModes: readonly ScenarioMoveMode[];
  /** Railways exist, or can be built (lines, stations, rail yards, train places). */
  readonly rail: boolean;
  /** A sea connection exists (ports, landings, sea moves). */
  readonly sea: boolean;
  /** A unit type carries others (trucks, and the tanks that carry one). */
  readonly trucks: boolean;
}

export interface ScenarioMoveMode {
  readonly mode: MoveMode;
  readonly name: string;
}

const isGround = (type: UnitTypeDefinition): boolean => type.kind === "ground";

/** The scenario's word for a move mode: its `movement.modeNames`, else the game's own. */
export function moveModeName(scenario: Scenario, mode: MoveMode): string {
  return scenario.movement?.modeNames?.[mode] ?? modeNames[mode];
}

export function scenarioFeatures(scenario: Scenario): ScenarioFeatures {
  const { connections, linkModifiers, linkProjects, links, unitTypes } = scenario;
  const carries = (type: UnitTypeDefinition): boolean => type.effects.some((effect) => effect.kind === "transport");
  const trucks = unitTypes.some((type) => isGround(type) && carries(type));
  const rail =
    linkModifiers.rail !== undefined &&
    (linkProjects !== undefined || links.some((link) => link.modifiers.some((modifier) => modifier.kind === "rail")));
  const sea = connections.some((connection) => connection.kind === "sea");
  const present: Readonly<Record<MoveMode, boolean>> = {
    march: connections.some((connection) => connection.kind === "land"),
    // An army moves a second territory only when trucks carry it or every unit is mobile (cavalry).
    motor: unitTypes.some(
      (type) => isGround(type) && (carries(type) || type.effects.some((effect) => effect.kind === "mobile"))
    ),
    rail,
    sea
  };
  return {
    aircraft: unitTypes.some((type) => type.kind === "air"),
    buildings: scenario.buildings.length > 0,
    development: scenario.development.length > 0,
    generals: unitTypes.some((type) => type.kind === "general"),
    moveModes: moveModes.filter((mode) => present[mode]).map((mode) => ({ mode, name: moveModeName(scenario, mode) })),
    rail,
    sea,
    trucks
  };
}

/** The legs an order carries for a route: none for a plain step, as Move planning does. */
export function orderLegs(route: Pick<MoveRoute, "legs" | "shape">): readonly MoveLeg[] | undefined {
  return route.shape === "step" ? undefined : route.legs;
}
