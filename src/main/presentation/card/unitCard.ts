import { isSeaZone } from "../../engine/lookup";
import { findTypeOfUnit } from "../../engine/units/lookup";
import type { FactionId, GameState, Scenario, TerritoryId, UnitId, UnitState, UnitSymbol } from "../../engine/types";
import { armyFigures } from "./army";
import { unitDesignation } from "../words/names";
import { unitName } from "../words/names";

/**
 * What a small unit card prints, read from the engine as the old counter
 * did: the short name, the NATO sign, the values that fight now (the full values when they
 * differ), and the share of full strength for its bar.
 */
export interface UnitCardView {
  readonly color: string;
  readonly demoralized: boolean;
  /** The type's full values, "8-11", when the unit fights with less. */
  readonly full?: string;
  readonly name: string;
  /** Men now over men at full strength, 0 to 1. */
  readonly share: number;
  readonly shortName: string;
  readonly symbol?: UnitSymbol;
  readonly unitId: UnitId;
  /** Attack and defence as wargames print them: "8-11". */
  readonly values: string;
}

/**
 * What a small unit card prints, as words: its short name, its values and, struck through, its
 * full values. The button holding a card starts its name with them (WCAG 2.5.3, label in name).
 */
export function cardWords(view: UnitCardView): string {
  return [view.shortName, view.values, ...(view.full === undefined ? [] : [view.full])].join(" ");
}

/** Attack and defence as wargames print them: "8-11". */
export function valuesLabel(attack: number, defence: number): string {
  return `${String(attack)}-${String(defence)}`;
}

/** Share of full strength, 0 to 1, for strength bars. */
export function strengthShare(strength: number, fullStrength: number): number {
  return fullStrength <= 0 ? 0 : Math.min(1, Math.max(0, strength / fullStrength));
}

export function unitCardView(scenario: Scenario, state: GameState, unit: UnitState): UnitCardView {
  const figures = armyFigures(scenario, state, unit);
  const name = unitName(scenario, unit.id);
  const symbol = findTypeOfUnit(scenario, state.raised, unit.id)?.symbol;
  const designation = scenario.index.units.get(unit.id)?.designation;
  return {
    color: scenario.factions.find((faction) => faction.id === unit.factionId)?.color ?? "currentColor",
    demoralized: figures.demoralized,
    ...(figures.reduced ? { full: valuesLabel(figures.fullAttack, figures.fullDefence) } : {}),
    name,
    share: strengthShare(figures.strength, figures.fullStrength),
    shortName: designation ?? unitDesignation(name),
    ...(symbol === undefined ? {} : { symbol }),
    unitId: unit.id,
    values: valuesLabel(figures.attack, figures.defence)
  };
}

/** The card of a unit in play, if its type is known (one of no known type has none). */
export function stackCardOf(scenario: Scenario, state: GameState, unitId: UnitId): UnitCardView | undefined {
  const unit = state.units[unitId];
  return unit === undefined || findTypeOfUnit(scenario, state.raised, unitId) === undefined
    ? undefined
    : unitCardView(scenario, state, unit);
}

/**
 * The units a press on a place's marker drags: the side's there that move on the ground, or on
 * the sea; where soldiers and ships share a place (a port), the soldiers, and only ships when
 * there are no soldiers. Aircraft have their own cards.
 */
export function markerDragUnits(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): readonly UnitId[] {
  const here = Object.values(state.units).filter(
    (unit) =>
      unit.territoryId === territoryId &&
      unit.factionId === factionId &&
      findTypeOfUnit(scenario, state.raised, unit.id)?.kind !== "air"
  );
  const soldiers = here.filter((unit) => findTypeOfUnit(scenario, state.raised, unit.id)?.kind !== "naval");
  // An army at sea walks like a ship; in port the soldiers go by land and the ships by sea.
  return (isSeaZone(scenario, territoryId) || soldiers.length === 0 ? here : soldiers).map((unit) => unit.id);
}
