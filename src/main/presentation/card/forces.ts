import { unitKind } from "../../engine/units/lookup";
import type { FactionId, GameState, Scenario, TerritoryId, UnitState } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/card";
import { groupFigures } from "./army";
import { factionName } from "../words/names";

/** Each side's forces in a place: its units on the ground and their attack and defence. */

/** One side's forces in the place: "5 units · attack 12 · defence 23". */
export interface ForceLine {
  readonly factionId: FactionId;
  readonly own: boolean;
  readonly side: string;
  readonly text: string;
}

/** The units that fight on the ground for a side here (aircraft have their own rows; generals count). */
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

/** The forces line of units: their count, then attack and defence in words. */
export function forcesText(scenario: Scenario, view: GameState, units: readonly UnitState[]): string {
  const figures = groupFigures(scenario, view, units);
  return t("card.forces", { attack: figures.attack, count: figures.count, defence: figures.defence });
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
  readonly side: string;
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
    const figures = groupFigures(scenario, view, theirs);
    return [
      {
        attack: figures.attack,
        defence: figures.defence,
        factionId: id,
        side: factionName(scenario, id),
        units: figures.count
      }
    ];
  });
}
