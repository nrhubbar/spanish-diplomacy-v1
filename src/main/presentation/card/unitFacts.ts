import { generalOf } from "../../engine/generals/identity";
import { findTypeOfUnit } from "../../engine/units/lookup";
import { canRally, commandBonus, traitRollFor } from "../../engine/generals/command";
import type {
  CombatRole,
  GameState,
  Resources,
  Scenario,
  TerritoryId,
  UnitEffect,
  UnitId,
  UnitState,
  UnitSymbol
} from "../../engine/types";
import { formatNumber, type MessageKey, t } from "../../i18n";
import "../../i18n/en/card";
import { armyAllowance } from "../../engine/movement/allowance";
import { armyFigures } from "./army";
import { amountText } from "../economy/amounts";
import { signedTenths, tenths } from "../words/numbers";
import { listNames, territoryName, unitName } from "../words/names";
import { weatherModifierName } from "../words/weather";
import { actionLabel } from "./orderRows";
import type { FactKind } from "./placeFacts";

/** One unit's details: its effects in sentences, its figures, its small card, and a general's command. */

/** A unit type's effect in a sentence; those a general's own lines say are left to them. */
export function effectText(effect: UnitEffect): string | undefined {
  switch (effect.kind) {
    case "roll-bonus-per-points": {
      const text = t(effect.role === "attack" ? "card.effectBonusAttack" : "card.effectBonusDefence", {
        bonus: signedTenths(effect.bonus),
        max: signedTenths(effect.max),
        per: effect.per
      });
      return effect.exceptWeather.length === 0
        ? text
        : `${text} ${t("card.effectNotIn", { weather: listNames(effect.exceptWeather.map(weatherModifierName)) })}`;
    }
    case "cannot-attack-alone":
      return t("card.effectNotAlone");
    case "transport":
      return t("card.effectCarries", { count: effect.carries });
    case "mobile":
      return t("card.effectMobile");
    case "raid-defence":
      return t("card.effectRaidDefence", { roll: signedTenths(effect.roll) });
    case "trains-in-contested":
      return t("card.effectTrains");
    case "battle-support":
      return t("card.effectSupport", { roll: signedTenths(effect.roll) });
    case "air-battle":
      return t("card.effectAirBattle", { roll: signedTenths(effect.roll) });
    default:
      // A general's command bonus and rally are said by `generalEffect`.
      return undefined;
  }
}

/**
 * a unit row's details: what the unit does beyond its values. A general's effect on
 * the dice, an aircraft's range and missions, its type's effects, and (unless `upkeep` is false,
 * as in the details table, which has its own rows for it) its upkeep.
 */
export function unitEffects(scenario: Scenario, view: GameState, unitId: UnitId, upkeep = true): readonly string[] {
  const type = findTypeOfUnit(scenario, view.raised, unitId);
  if (type === undefined) return [];
  const air =
    type.air === undefined
      ? []
      : [t("card.effectAir", { missions: listNames(type.air.missions.map(actionLabel)), range: type.air.range })];
  const costs =
    !upkeep || !paysUpkeep(scenario, type.upkeep)
      ? []
      : [t("card.effectUpkeep", { amount: amountText(scenario, type.upkeep, ", ") })];
  const lines = [
    ...(generalEffect(scenario, view, unitId) ?? []),
    ...air,
    ...type.effects.flatMap((effect) => effectText(effect) ?? []),
    ...costs
  ];
  return lines.length === 0 ? [t("card.effectNone")] : lines;
}

export function paysUpkeep(scenario: Scenario, upkeep: Resources): boolean {
  return scenario.rules.economy !== "none" && Object.values(upkeep).some((value) => value !== 0);
}

/** One row of a unit's details table: its icon, its name, its figure, and a bar for its men. */
export interface UnitStat {
  readonly bar?: { readonly max: number; readonly value: number };
  readonly kind: FactKind;
  readonly label: string;
  readonly note: string;
  readonly value: string;
}

/**
 * A unit's details as a table, with the facts grid's icons: attack, defence,
 * men of full strength with a bar, how far it moves (an aircraft: its range), and its upkeep a
 * turn in each resource.
 */
export function unitStats(scenario: Scenario, view: GameState, unitId: UnitId): readonly UnitStat[] {
  const unit = view.units[unitId];
  const type = findTypeOfUnit(scenario, view.raised, unitId);
  if (unit === undefined || type === undefined) return [];
  const figures = armyFigures(scenario, view, unit);
  const moves =
    type.air === undefined
      ? {
          label: t("card.factMoves"),
          note: t("card.note.moves"),
          value: String(armyAllowance(scenario, view, unit.factionId, unit.territoryId, [unitId]))
        }
      : { label: t("card.factRange"), note: t("card.note.range"), value: String(type.air.range) };
  const upkeep = paysUpkeep(scenario, type.upkeep)
    ? scenario.resources.map((resource, index): UnitStat => ({
        kind: index === 0 ? "money" : "people",
        label: t("card.factUpkeep", { resource: resource.name }),
        note: t("card.note.upkeep", { resource: resource.name }),
        value: amountText(scenario, { [resource.id]: type.upkeep[resource.id] ?? 0 }, ", ")
      }))
    : [];
  return [
    { kind: "attack", label: t("card.factAttack"), note: t("card.note.unitAttack"), value: String(figures.attack) },
    { kind: "defence", label: t("card.factDefence"), note: t("card.note.unitDefence"), value: String(figures.defence) },
    {
      bar: { max: figures.fullStrength, value: figures.strength },
      kind: "men",
      label: t("card.factMen"),
      note: t("card.note.unitMen"),
      value: t("card.menOf", { full: formatNumber(figures.fullStrength), men: formatNumber(figures.strength) })
    },
    {
      kind: "fatigue",
      label: t("card.factFatigue"),
      note: t("card.note.unitFatigue"),
      value: t("card.fatigueOf", { fatigue: figures.fatigue, max: scenario.d20.fatigue.demoralizedLevel })
    },
    {
      kind: "morale",
      label: t("card.factMorale"),
      note: t("card.note.unitMorale"),
      value: figures.demoralized ? t("card.demoralized") : t("card.moraleSteady")
    },
    { kind: "moves", ...moves },
    ...upkeep
  ];
}

/** A unit as a small card: its marker, its name, attack-defence and its men of full strength. */
export interface SmallUnitCard {
  readonly attack: number;
  readonly color?: string;
  readonly defence: number;
  readonly fullMen: number;
  readonly men: number;
  readonly name: string;
  readonly symbol?: UnitSymbol;
  readonly unitId: UnitId;
}

export function smallUnitCards(
  scenario: Scenario,
  view: GameState,
  units: readonly UnitState[]
): readonly SmallUnitCard[] {
  return units.map((unit) => {
    const figures = armyFigures(scenario, view, unit);
    const symbol = findTypeOfUnit(scenario, view.raised, unit.id)?.symbol;
    const color = scenario.factions.find((faction) => faction.id === unit.factionId)?.color;
    return {
      attack: figures.attack,
      ...(color === undefined ? {} : { color }),
      defence: figures.defence,
      fullMen: figures.fullStrength,
      men: figures.strength,
      name: unitName(scenario, unit.id),
      ...(symbol === undefined ? {} : { symbol }),
      unitId: unit.id
    };
  });
}

/** An aircraft's or general's card: what it is and where it stands. */
export function pieceFacts(scenario: Scenario, view: GameState, unitId: UnitId, territoryId: TerritoryId): string {
  const type = findTypeOfUnit(scenario, view.raised, unitId);
  return t("card.pieceAt", { place: territoryName(scenario, territoryId), type: type?.name ?? "" });
}

/** What a general does to the dice, a sentence a fact, from the scenario's effects; undefined for any other unit. */
export function generalEffect(scenario: Scenario, view: GameState, unitId: UnitId): readonly string[] | undefined {
  const general = generalOf(scenario, view.raised, unitId);
  if (general === undefined) return undefined;
  const bonus = commandBonus(scenario, view.raised, unitId);
  const roll = (role: CombatRole): number => traitRollFor(scenario, general, role);
  const keys = {
    attack: { alone: "card.generalAttack", less: "card.generalLessAttack", more: "card.generalMoreAttack" },
    defence: { alone: "card.generalDefence", less: "card.generalLessDefence", more: "card.generalMoreDefence" }
  } as const satisfies Readonly<Record<CombatRole, Readonly<Record<"alone" | "less" | "more", MessageKey>>>>;
  const rallies =
    findTypeOfUnit(scenario, view.raised, unitId)?.effects.some((effect) => effect.kind === "rally") ?? false;
  const facts = [
    ...(bonus === 0 ? [] : [t("card.generalCommand", { bonus: signedTenths(bonus) })]),
    ...(["attack", "defence"] as const).flatMap((role) => {
      const value = roll(role);
      if (value === 0) return [];
      if (bonus === 0) return [t(keys[role].alone, { roll: signedTenths(value) })];
      return [
        value > 0 ? t(keys[role].more, { roll: signedTenths(value) }) : t(keys[role].less, { roll: tenths(-value) })
      ];
    }),
    ...(rallies && !canRally(scenario, view.raised, unitId) ? [t("card.generalNoRally")] : [])
  ];
  const trait = scenario.generalTraits.find((candidate) => candidate.id === general.traitId);
  return [
    ...(trait === undefined ? [] : [t("card.generalTrait", { trait: trait.name })]),
    ...(facts.length === 0 ? [t("card.generalNone")] : facts)
  ];
}
