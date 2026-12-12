import { isSeaZone } from "../../engine/lookup";
import { unitKind } from "../../engine/units/lookup";
import type { FactionId, GameState, Scenario, TerritoryId, UnitState } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/card";
import { type GroupFigures, groupFigures } from "./army";
import { factionName } from "../words/names";

/** Each side's forces in a place: its units on the ground and their attack and defence. */

/** One side's forces in the place: "5 units · attack 12 · defence 23". */
export interface ForceLine {
  readonly factionId: FactionId;
  readonly own: boolean;
  readonly side: string;
  readonly text: string;
}

/** Whether a unit is a ship. */
export const isShip = (scenario: Scenario, view: GameState, unit: UnitState): boolean =>
  unitKind(scenario, view.raised, unit.id) === "naval";

/** The units that fight here for a side, soldiers and ships alike (aircraft have their own rows; generals count). */
export function groundHere(
  scenario: Scenario,
  view: GameState,
  territoryId: TerritoryId,
  factionId?: FactionId
): readonly UnitState[] {
  return Object.values(view.units).filter(
    (unit) =>
      unit.territoryId === territoryId &&
      (factionId === undefined || unit.factionId === factionId) &&
      unitKind(scenario, view.raised, unit.id) !== "air"
  );
}

/**
 * What the units fight with in a place: at sea everything counts; on land only the soldiers, for
 * ships fight only at sea (their count is told apart, not added in).
 */
export function fightingFigures(
  scenario: Scenario,
  view: GameState,
  units: readonly UnitState[],
  territoryId: TerritoryId | undefined
): GroupFigures {
  const sea = territoryId !== undefined && isSeaZone(scenario, territoryId);
  return groupFigures(scenario, view, sea ? units : units.filter((unit) => !isShip(scenario, view, unit)));
}

/** "3 units", "2 ships", or "3 units and 2 ships": ships are counted apart from the soldiers. */
export function countText(units: number, ships: number): string {
  if (ships === 0) return t("card.countUnits", { count: units });
  if (units === 0) return t("card.countShips", { count: ships });
  return t("card.countBoth", {
    ships: t("card.countShips", { count: ships }),
    units: t("card.countUnits", { count: units })
  });
}

/** The forces line of units: their count (ships apart), then attack and defence in words. */
export function forcesText(scenario: Scenario, view: GameState, units: readonly UnitState[]): string {
  const ships = units.filter((unit) => isShip(scenario, view, unit)).length;
  const figures = fightingFigures(scenario, view, units, units[0]?.territoryId);
  const soldiers = units.length - ships;
  return t("card.forces", {
    attack: figures.attack,
    count: countText(soldiers, ships),
    defence: figures.defence
  });
}

/** Every side's forces here, the viewer's first, then in scenario order. */
export function forceLines(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): readonly ForceLine[] {
  const units = groundHere(scenario, view, territoryId);
  const sides = [factionId, ...scenario.factions.map((faction) => faction.id).filter((id) => id !== factionId)];
  return sides.flatMap((side) => {
    const theirs = units.filter((unit) => unit.factionId === side);
    return theirs.length === 0
      ? []
      : [
          {
            factionId: side,
            own: side === factionId,
            side: factionName(scenario, side),
            text: forcesText(scenario, view, theirs)
          }
        ];
  });
}

/** One side's row of the enemy forces table. */
export interface SideForces {
  readonly attack: number;
  readonly defence: number;
  readonly factionId: FactionId;
  /** Its ships, which are not among its `units`. */
  readonly ships: number;
  readonly side: string;
  /** Its soldiers: everything but ships (aircraft are not counted here). */
  readonly units: number;
}

/** Every other side's forces in the place, in scenario order, as table rows. */
export function enemySides(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): readonly SideForces[] {
  const units = groundHere(scenario, view, territoryId);
  return scenario.factions.flatMap(({ id }): SideForces[] => {
    const theirs = units.filter((unit) => unit.factionId === id);
    if (id === factionId || theirs.length === 0) return [];
    const figures = fightingFigures(scenario, view, theirs, territoryId);
    const ships = theirs.filter((unit) => isShip(scenario, view, unit)).length;
    return [
      {
        attack: figures.attack,
        defence: figures.defence,
        factionId: id,
        ships,
        side: factionName(scenario, id),
        units: theirs.length - ships
      }
    ];
  });
}
