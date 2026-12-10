import type { ActionOffer } from "../../engine/actions";
import { type UnitCardView, unitCardView } from "./unitCard";
import { findTypeOfUnit } from "../../engine/units/lookup";
import type {
  FactionId,
  GameState,
  Order,
  Scenario,
  TerritoryId,
  UnitId,
  UnitState,
  UnitSymbol
} from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/card";
import { armyFigures } from "./army";
import { territoryName, unitName } from "../words/names";

/** A side's units in a place, a row each: what it is, its figures, and its order this turn. */

/** One unit's row: its NATO marker in its side's colour, its name, what it is, and its order when it has one. */
export interface UnitRow {
  /** Its attack and defence, beside its name. */
  readonly attack?: number;
  readonly defence?: number;
  /** Its small unit card. */
  readonly card?: UnitCardView;
  /** The side's colour, for the marker's frame. */
  readonly color?: string;
  readonly detail: string;
  readonly name: string;
  readonly order?: string;
  readonly symbol?: UnitSymbol;
  readonly unitId: UnitId;
}

/** A unit's order this turn, as its row says it. */
export function unitOrderText(scenario: Scenario, order: Order | undefined): string | undefined {
  switch (order?.kind) {
    case "move":
      return t("card.unitMoving", { place: territoryName(scenario, order.to) });
    case "withdraw":
      return t("card.unitWithdrawing", { place: territoryName(scenario, order.to) });
    case "replenish":
      return t("card.unitReplenishing");
    case "disband":
      return t("card.unitDisbanding");
    case "sack":
      return t("card.unitSacked");
    case "air-mission":
      return t("card.unitFlying");
    default:
      return undefined;
  }
}

/** "Infantry regiment · attack 4 · defence 6 · 2,500 men", with fatigue and morale when they bite. */
export function unitDetail(scenario: Scenario, view: GameState, unit: UnitState): string {
  const figures = armyFigures(scenario, view, unit);
  return [
    t("card.unitValues", {
      attack: figures.attack,
      defence: figures.defence,
      men: figures.strength,
      type: findTypeOfUnit(scenario, view.raised, unit.id)?.name ?? ""
    }),
    ...(figures.demoralized ? [t("card.demoralized")] : []),
    ...(figures.fatigue > 0 ? [t("card.fatigue", { fatigue: figures.fatigue })] : [])
  ].join(" · ");
}

export function unitRows(
  scenario: Scenario,
  view: GameState,
  units: readonly UnitState[],
  orderOf: (unitId: UnitId) => Order | undefined
): readonly UnitRow[] {
  return units.map((unit) => {
    const order = unitOrderText(scenario, orderOf(unit.id));
    const symbol = findTypeOfUnit(scenario, view.raised, unit.id)?.symbol;
    const color = scenario.factions.find((faction) => faction.id === unit.factionId)?.color;
    const figures = armyFigures(scenario, view, unit);
    return {
      attack: figures.attack,
      card: unitCardView(scenario, view, unit),
      defence: figures.defence,
      ...(color === undefined ? {} : { color }),
      detail: unitDetail(scenario, view, unit),
      name: unitName(scenario, unit.id),
      ...(order === undefined ? {} : { order }),
      ...(symbol === undefined ? {} : { symbol }),
      unitId: unit.id
    };
  });
}

/** Every unit of a side in a place, ground, air and generals, in the order the state keeps them. */
export function unitsHere(view: GameState, factionId: FactionId, territoryId: TerritoryId): readonly UnitState[] {
  return Object.values(view.units).filter((unit) => unit.territoryId === territoryId && unit.factionId === factionId);
}

/**
 * A place's card is tall on a phone (up to 85% of the height) when it
 * has a long scroll to work in: the side's Units there, Invade, or another side's ground.
 */
export function placeCardTall(
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  offers: readonly ActionOffer[]
): boolean {
  const control = view.control[territoryId];
  const own = control !== undefined && control.kind !== "contested" && control.factionId === factionId;
  return !own || unitsHere(view, factionId, territoryId).length > 0 || offers.some((offer) => offer.kind === "invade");
}
