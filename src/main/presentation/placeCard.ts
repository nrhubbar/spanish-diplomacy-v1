import { type ActionKind, type ActionOffer, isMissionAction } from "../engine/actions";
import { type UnitCardView, unitCardView } from "./unitCard";
import { generalOf, isGroundUnit, unitKindIn, unitTypeIn } from "../engine/air/pieces";
import { battleModifiers, type FightingSide } from "../engine/d20/modifiers";
import { canRally, commandBonus, traitRollFor } from "../engine/generals/command";
import { subTerritoryYield } from "../engine/economy/income";
import { sumResources } from "../engine/economy/resources";
import { passName } from "../engine/network/links";
import { heldBy, holdersIn, isContested, isPartitioned, subTerritoriesOf } from "../engine/partition/holders";
import { weatherIn } from "../engine/weather";
import { worksRoll } from "../engine/works";
import type { CombatModifier, CombatRole, FactionId, GameState, Order, Resources, Scenario, SubTerritoryId, TerritoryId, UnitEffect, UnitId, UnitState, UnitSymbol, WeatherId } from "../engine/types";
import { formatNumber, type MessageKey, t } from "../i18n";
import "../i18n/en/card";
import { armyAllowance } from "../engine/movement/allowance";
import { armyFigures, groupFigures } from "./army";
import { amountText, signedResourceAmount } from "./economy";
import { signedTenths, tenths } from "./numbers";
import { dieEffect, type DieKind } from "./dieEffects";
import { refusalText } from "./refusals";
import { factionName, listNames, territoryName, unitName } from "./text";
import { weatherModifierName } from "./weatherName";

/**
 * U-5, U-25, Revision 2: the place card's words. Who holds it and the contested line, the facts
 * grid (each figure with the name its icon is read by), each side's forces, the units with their
 * effects, what units left alone will do, and the order rows with their one reason when refused.
 * Contested ground is said here and nowhere else.
 */

/** Who holds the place, and the contested line when it applies. */
export interface PlaceFacts {
  readonly contested?: string;
  /** The words: the holder's name, the districts held, or that no one holds it. */
  readonly holder: string;
  /** Revision 3 (item 4): the one side that holds the place, drawn with its flag before its name. */
  readonly holderFactionId?: FactionId;
}

/** Who holds a place, from the viewer's side. */
export type Ground = "friendly" | "contested" | "enemy" | "open";

export function groundOf(view: Pick<GameState, "control">, factionId: FactionId, territoryId: TerritoryId): Ground {
  const control = view.control[territoryId];
  if (control === undefined) return "open";
  if (control.kind === "contested") return control.factionIds.includes(factionId) ? "contested" : "enemy";
  return control.factionId === factionId ? "friendly" : "enemy";
}

/** U-16: the place is contested under the provinces module: no income, no building, no recruiting. */
export function contestedHere(scenario: Scenario, view: GameState, territoryId: TerritoryId): boolean {
  return isPartitioned(scenario) && isContested(scenario, view, territoryId);
}

/** Revision 3 (item 4): the holder by name, with no "Yours" or "Held by": the flag beside it says whose. */
function holderFact(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): Pick<PlaceFacts, "holder" | "holderFactionId"> {
  const control = view.control[territoryId];
  if (control === undefined) return { holder: t("card.heldByNone") };
  if (control.kind === "contested") {
    if (!isPartitioned(scenario)) return { holder: t("card.contestedShort") };
    const own = heldBy(scenario, view.subTerritories, territoryId, factionId).length;
    return { holder: t("card.districtsHeld", { own, total: subTerritoriesOf(scenario, territoryId).length }) };
  }
  return { holder: factionName(scenario, control.factionId), holderFactionId: control.factionId };
}

export function placeFacts(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): PlaceFacts {
  const holder = holderFact(scenario, view, factionId, territoryId);
  if (!contestedHere(scenario, view, territoryId)) return holder;
  return { contested: scenario.rules.economy === "none" ? t("card.contestedShort") : t("card.contested"), ...holder };
}

/** The icon a fact is drawn with; the icon is all the grid shows of its name. */
export type FactKind = "attack" | "defence" | "men" | "money" | "people" | "moves" | "morale" | DieKind;

/**
 * One cell of the facts grid: its icon, the name the icon is read by, what it means (its note),
 * the figure beside it, and its value on the attacker's die when it changes the roll.
 */
export interface Fact {
  /** Revision 3 (item 7): the signed change to the attacker's roll; set on every cell that can change it, 0 included. */
  readonly die?: number;
  readonly kind: FactKind;
  readonly label: string;
  readonly note: string;
  readonly value: string;
  /** The weather's own icon, for the weather cell. */
  readonly weatherId?: WeatherId;
}

/** $2: what the place pays its one holder a turn, a cell for each resource; none without an economy, a holder, or while contested. */
function incomeFacts(scenario: Scenario, view: GameState, territoryId: TerritoryId): readonly Fact[] {
  if (scenario.rules.economy === "none" || contestedHere(scenario, view, territoryId)) return [];
  const holders = holdersIn(scenario, view.subTerritories, territoryId);
  if (holders.length !== 1) return [];
  const total = sumResources(...subTerritoriesOf(scenario, territoryId).flatMap((sub) => {
    const site = view.subTerritories[sub.id];
    return site === undefined ? [] : [subTerritoryYield(scenario, site)];
  }));
  // The first resource is money, every other one people (Funds, Manpower), as the top bar draws them.
  return scenario.resources.map((resource, index): Fact => ({
    kind: index === 0 ? "money" : "people",
    label: t("card.factIncome", { resource: resource.name }),
    note: t("card.note.income", { resource: resource.name }),
    value: signedResourceAmount(scenario, resource.id, total[resource.id] ?? 0)
  }));
}

/** R8: the works there, their level, and what they take off an assault's roll when their side defends it; named for another side's. */
function worksFacts(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): readonly Fact[] {
  const works = view.fortification[territoryId];
  if (works === undefined || works.level <= 0) return [];
  const label = works.factionId === factionId ? t("card.factWorks") : t("card.factWorksBy", { side: factionName(scenario, works.factionId) });
  // Only the works of a side holding or defending the place count in an assault on it (M22): others' get no chip.
  const counts = defendersOf(view, territoryId).includes(works.factionId);
  return [{ ...(counts ? { die: -worksRoll(scenario, works.level) } : {}), kind: "works", label, note: t("card.note.works"), value: t("card.factWorksLevel", { level: works.level }) }];
}

/** D7: this turn's weather there, and what it does to an attacker's roll, "+0" when nothing. */
function weatherFacts(scenario: Scenario, view: GameState, territoryId: TerritoryId): readonly Fact[] {
  const weather = weatherIn(scenario, view, territoryId);
  if (weather === undefined) return [];
  return [{ die: weather.attackRoll, kind: "weather", label: t("card.factWeather"), note: t("card.note.weather"), value: weather.name, weatherId: weather.id }];
}

/** Who would defend the place: its holder, or every side sharing it. */
function defendersOf(view: GameState, territoryId: TerritoryId): readonly FactionId[] {
  const control = view.control[territoryId];
  if (control === undefined) return [];
  return control.kind === "contested" ? control.factionIds : [control.factionId];
}

/** The place's own die modifiers as an attack on it would meet them, with no armies on either side (so only the place counts). */
export function placeModifiers(scenario: Scenario, view: GameState, territoryId: TerritoryId): readonly CombatModifier[] {
  const defenders = defendersOf(view, territoryId);
  const attacker = scenario.factions.find((faction) => !defenders.includes(faction.id))?.id;
  if (attacker === undefined || defenders.length === 0) return [];
  const nobody = (role: CombatRole): FightingSide => ({ role, side: { armies: [], value: 0 }, units: [] });
  return battleModifiers(scenario, view, view.weather, { attackerFactionId: attacker, defenderFactionIds: defenders, diggingIn: true, territoryId }, nobody("attack"), nobody("defence"));
}

/** A place's own die modifier as a cell; the works and the weather have cells of their own. */
function modifierFact(scenario: Scenario, modifier: CombatModifier): readonly Fact[] {
  switch (modifier.kind) {
    case "barricades":
    case "faction":
    case "building": {
      const effect = dieEffect(scenario, modifier);
      return [{ die: effect.value, kind: effect.kind, label: effect.name, note: effect.note, value: "" }];
    }
    default:
      return [];
  }
}

/**
 * D3-D7, $4, R6: the die modifiers the place gives its defender (barricades, a side's resistance,
 * fortifications), then its mountain passes. Signed as the attacker's roll.
 */
function modifierFacts(scenario: Scenario, view: GameState, territoryId: TerritoryId): readonly Fact[] {
  return [...placeModifiers(scenario, view, territoryId).flatMap((modifier) => modifierFact(scenario, modifier)), ...passFacts(scenario, territoryId)];
}

/** The mountain passes into a place: links with one end in it and the other outside, by name. */
export function passesInto(scenario: Scenario, territoryId: TerritoryId): readonly string[] {
  const inside = (sub: SubTerritoryId): boolean => scenario.index.subTerritories.get(sub)?.territoryId === territoryId;
  return [...new Set(scenario.links.flatMap((link) => {
    const name = passName(link);
    return name !== undefined && inside(link.a) !== inside(link.b) ? [name] : [];
  }))];
}

/**
 * R6, Revision 3 (item 10): one cell for every mountain pass into the place. The engine counts at
 * most one pass a battle, and only when every attacker crosses one, so the passes share a cell
 * whose note names them.
 */
function passFacts(scenario: Scenario, territoryId: TerritoryId): readonly Fact[] {
  const roll = scenario.linkModifiers.pass?.defenderRoll ?? 0;
  const names = passesInto(scenario, territoryId);
  if (roll === 0 || names.length === 0) return [];
  // The scenario's pass roll is already the change to the attacker's roll (R6), negative.
  return [{
    die: roll,
    kind: "pass",
    label: t("card.factPasses", { count: names.length }),
    note: t("card.note.passes", { count: names.length, passes: listNames(names) }),
    value: ""
  }];
}

/**
 * Revision 2: the facts grid, two columns of icon and figure like a printed data card. The
 * forces' attack, defence and men (the viewer's own when they stand there, else everyone's),
 * the income, the works, the weather, then each die modifier that applies there. Revision 3:
 * every cell that changes the roll carries its value on the attacker's die.
 */
export function factGrid(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): readonly Fact[] {
  const here = groundHere(scenario, view, territoryId);
  const own = here.filter((unit) => unit.factionId === factionId);
  const figures = groupFigures(scenario, view, own.length > 0 ? own : here);
  return [
    { kind: "attack", label: t("card.factAttack"), note: t("card.note.attack"), value: String(figures.attack) },
    { kind: "defence", label: t("card.factDefence"), note: t("card.note.defence"), value: String(figures.defence) },
    { kind: "men", label: t("card.factMen"), note: t("card.note.men"), value: formatNumber(figures.strength) },
    ...incomeFacts(scenario, view, territoryId),
    ...worksFacts(scenario, view, factionId, territoryId),
    ...weatherFacts(scenario, view, territoryId),
    ...modifierFacts(scenario, view, territoryId)
  ];
}

/** One side's forces in the place: "5 units · attack 12 · defence 23". */
export interface ForceLine {
  readonly factionId: FactionId;
  readonly own: boolean;
  readonly side: string;
  readonly text: string;
}

/** The units that fight on the ground for a side here (aircraft have their own rows; generals count). */
export function groundHere(scenario: Scenario, view: GameState, territoryId: TerritoryId, factionId?: FactionId): readonly UnitState[] {
  return Object.values(view.units).filter((unit) => unit.territoryId === territoryId && (factionId === undefined || unit.factionId === factionId)
    && unitKindIn(scenario, view.raised, unit.id) !== "air");
}

/** U-25: the forces line of units: their count, then attack and defence in words. */
export function forcesText(scenario: Scenario, view: GameState, units: readonly UnitState[]): string {
  const figures = groupFigures(scenario, view, units);
  return t("card.forces", { attack: figures.attack, count: figures.count, defence: figures.defence });
}

/** Every side's forces here, the viewer's first, then in scenario order. */
export function forceLines(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): readonly ForceLine[] {
  const units = groundHere(scenario, view, territoryId);
  const sides = [factionId, ...scenario.factions.map((faction) => faction.id).filter((id) => id !== factionId)];
  return sides.flatMap((side) => {
    const theirs = units.filter((unit) => unit.factionId === side);
    return theirs.length === 0 ? [] : [{ factionId: side, own: side === factionId, side: factionName(scenario, side), text: forcesText(scenario, view, theirs) }];
  });
}

/** One unit's row: its NATO marker in its side's colour, its name, what it is, and its order when it has one. */
export interface UnitRow {
  /** Revision 4 (item 6): its attack and defence, beside its name. */
  readonly attack?: number;
  readonly defence?: number;
  /** Revision 3 (item 21): its small unit card. */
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

/** U-25: "Infantry regiment · attack 4 · defence 6 · 2,500 men", with fatigue and morale when they bite. */
export function unitDetail(scenario: Scenario, view: GameState, unit: UnitState): string {
  const figures = armyFigures(scenario, view, unit);
  return [
    t("card.unitValues", { attack: figures.attack, defence: figures.defence, men: figures.strength, type: unitTypeIn(scenario, view.raised, unit.id)?.name ?? "" }),
    ...(figures.demoralized ? [t("card.demoralized")] : []),
    ...(figures.fatigue > 0 ? [t("card.fatigue", { fatigue: figures.fatigue })] : [])
  ].join(" · ");
}

export function unitRows(scenario: Scenario, view: GameState, units: readonly UnitState[], orderOf: (unitId: UnitId) => Order | undefined): readonly UnitRow[] {
  return units.map((unit) => {
    const order = unitOrderText(scenario, orderOf(unit.id));
    const symbol = unitTypeIn(scenario, view.raised, unit.id)?.symbol;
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
 * Revision 4 (compact pass): a place's card is tall on a phone (up to 85% of the height) when it
 * has a long scroll to work in: the side's Units there, Invade, or another side's ground.
 */
export function placeCardTall(view: GameState, factionId: FactionId, territoryId: TerritoryId, offers: readonly ActionOffer[]): boolean {
  const control = view.control[territoryId];
  const own = control !== undefined && control.kind !== "contested" && control.factionId === factionId;
  return !own || unitsHere(view, factionId, territoryId).length > 0 || offers.some((offer) => offer.kind === "invade");
}

/** E6: a unit type's effect in a sentence; those a general's own lines say are left to them. */
export function effectText(effect: UnitEffect): string | undefined {
  switch (effect.kind) {
    case "roll-bonus-per-points": {
      const text = t(effect.role === "attack" ? "card.effectBonusAttack" : "card.effectBonusDefence", { bonus: signedTenths(effect.bonus), max: signedTenths(effect.max), per: effect.per });
      return effect.exceptWeather.length === 0 ? text : `${text} ${t("card.effectNotIn", { weather: listNames(effect.exceptWeather.map(weatherModifierName)) })}`;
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
 * Revision 2, a unit row's details: what the unit does beyond its values. A general's effect on
 * the dice, an aircraft's range and missions, its type's effects, and (unless `upkeep` is false,
 * as in the details table, which has its own rows for it) its upkeep.
 */
export function unitEffects(scenario: Scenario, view: GameState, unitId: UnitId, upkeep = true): readonly string[] {
  const type = unitTypeIn(scenario, view.raised, unitId);
  if (type === undefined) return [];
  const air = type.air === undefined ? [] : [t("card.effectAir", { missions: listNames(type.air.missions.map(actionLabel)), range: type.air.range })];
  const costs = !upkeep || !paysUpkeep(scenario, type.upkeep) ? [] : [t("card.effectUpkeep", { amount: amountText(scenario, type.upkeep, ", ") })];
  const lines = [...(generalEffect(scenario, view, unitId) ?? []), ...air, ...type.effects.flatMap((effect) => effectText(effect) ?? []), ...costs];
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
 * Revision 3 (item 14): a unit's details as a table, with the facts grid's icons: attack, defence,
 * men of full strength with a bar, how far it moves (an aircraft: its range), and its upkeep a
 * turn in each resource.
 */
export function unitStats(scenario: Scenario, view: GameState, unitId: UnitId): readonly UnitStat[] {
  const unit = view.units[unitId];
  const type = unitTypeIn(scenario, view.raised, unitId);
  if (unit === undefined || type === undefined) return [];
  const figures = armyFigures(scenario, view, unit);
  const moves = type.air === undefined
    ? { label: t("card.factMoves"), note: t("card.note.moves"), value: String(armyAllowance(scenario, view, unit.factionId, unit.territoryId, [unitId])) }
    : { label: t("card.factRange"), note: t("card.note.range"), value: String(type.air.range) };
  const upkeep = paysUpkeep(scenario, type.upkeep) ? scenario.resources.map((resource, index): UnitStat => ({
    kind: index === 0 ? "money" : "people",
    label: t("card.factUpkeep", { resource: resource.name }),
    note: t("card.note.upkeep", { resource: resource.name }),
    value: amountText(scenario, { [resource.id]: type.upkeep[resource.id] ?? 0 }, ", ")
  })) : [];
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
    { kind: "fatigue", label: t("card.factFatigue"), note: t("card.note.unitFatigue"), value: t("card.fatigueOf", { fatigue: figures.fatigue, max: scenario.d20.fatigue.demoralizedLevel }) },
    { kind: "morale", label: t("card.factMorale"), note: t("card.note.unitMorale"), value: figures.demoralized ? t("card.demoralized") : t("card.moraleSteady") },
    { kind: "moves", ...moves },
    ...upkeep
  ];
}

/** Revision 3 (item 8): a unit as a small card: its marker, its name, attack-defence and its men of full strength. */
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

export function smallUnitCards(scenario: Scenario, view: GameState, units: readonly UnitState[]): readonly SmallUnitCard[] {
  return units.map((unit) => {
    const figures = armyFigures(scenario, view, unit);
    const symbol = unitTypeIn(scenario, view.raised, unit.id)?.symbol;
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

/** Revision 3 (item 8): one side's row of the enemy forces table. */
export interface SideForces {
  readonly attack: number;
  readonly defence: number;
  readonly factionId: FactionId;
  readonly side: string;
  readonly units: number;
}

/** Every other side's forces in the place, in scenario order, as table rows. */
export function enemySides(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): readonly SideForces[] {
  const units = groundHere(scenario, view, territoryId);
  return scenario.factions.flatMap(({ id }): SideForces[] => {
    const theirs = units.filter((unit) => unit.factionId === id);
    if (id === factionId || theirs.length === 0) return [];
    const figures = groupFigures(scenario, view, theirs);
    return [{ attack: figures.attack, defence: figures.defence, factionId: id, side: factionName(scenario, id), units: figures.count }];
  });
}

/**
 * O5, U-16: what the place's units without an order will do: dig in (rest, when every one of
 * them is demoralized), or keep attacking in contested ground. Undefined when every one has an order.
 */
export function standingOrderText(scenario: Scenario, view: GameState, territoryId: TerritoryId, idle: readonly UnitState[]): string | undefined {
  const kind = standingOrderKind(scenario, view, territoryId, idle);
  return kind === undefined ? undefined : t(standingKeys[kind]);
}

export type StandingKind = "attack" | "dig-in" | "rest";

const standingKeys = { attack: "card.standingAttack", "dig-in": "card.standingDigIn", rest: "card.standingRest" } as const satisfies Readonly<Record<StandingKind, MessageKey>>;
const standingShortKeys = { attack: "card.noneAttack", "dig-in": "card.noneDigIn", rest: "card.noneRest" } as const satisfies Readonly<Record<StandingKind, MessageKey>>;

/** What the place's units with no order do, as a kind; undefined when none of them fights on the ground. */
export function standingOrderKind(scenario: Scenario, view: GameState, territoryId: TerritoryId, idle: readonly UnitState[]): StandingKind | undefined {
  const fighting = idle.filter((unit) => isGroundUnit(scenario, view.raised, unit.id));
  if (fighting.length === 0) return undefined;
  if (contestedHere(scenario, view, territoryId)) return "attack";
  return fighting.every((unit) => unit.morale.demoralized) ? "rest" : "dig-in";
}

/** Revision 4 (item 4): what No order yet's units do, beside its heading: "they dig in". */
export function standingShort(kind: StandingKind): string {
  return t(standingShortKeys[kind]);
}

/**
 * One order row of the card (Revision 2: one button per row, its icon then its word): an action,
 * its words, and why it is greyed. `kind` is the engine's, read generically, so a kind added
 * later gets a row with the default icon and words until it is given its own.
 */
export interface OrderRow {
  readonly kind: ActionKind;
  readonly label: string;
  /** The order most often given here, drawn as the main button. */
  readonly main: boolean;
  readonly offer: ActionOffer;
  readonly reason?: string;
}

/** The words of each kind; a kind added later reads as a plain order until it is given its own. */
const actionKeys: Readonly<Partial<Record<string, MessageKey>>> = {
  build: "card.actionBuild",
  disband: "card.actionDisband",
  "dig-in": "card.actionDigIn",
  invade: "card.actionInvade",
  move: "card.actionMove",
  patrol: "card.missionPatrol",
  raid: "card.missionRaid",
  recon: "card.missionRecon",
  recruit: "card.actionRecruit",
  reinforce: "card.actionReinforce",
  replenish: "card.actionReplenish",
  sack: "card.actionSack",
  support: "card.missionSupport",
  withdraw: "card.actionWithdraw"
};

/**
 * The order of the rows: moving first, then the missions, then what stays, then what is lost; a kind not listed comes after the missions.
 * The missions all share one place ("mission"): they keep the order the offers come in, which is the order the aircraft's types list them (the first is the default).
 */
const actionOrder: readonly string[] = ["move", "withdraw", "invade", "reinforce", "mission", "dig-in", "replenish", "recruit", "build", "disband", "sack"];
const mainKinds: ReadonlySet<string> = new Set(["move", "withdraw"]);
const rank = (kind: string): number => {
  const at = actionOrder.indexOf(isMissionAction(kind as ActionKind) ? "mission" : kind);
  return at < 0 ? actionOrder.indexOf("dig-in") - 0.5 : at;
};

/** An action's name on its row; a kind without words of its own is a plain order. */
export function actionLabel(kind: string): string {
  return t(actionKeys[kind] ?? "card.actionOther");
}

/** Refusals the contested line already says (U-16: said once, on the place's card): their rows are left out there. */
const contestedRefusals: ReadonlySet<string> = new Set(["move-in-contested-ground", "recruit-contested", "build-contested", "replenish-contested"]);

/**
 * The card's order rows, in `actionOrder`. A kind the card shows another way (Recruit and Build
 * have their own sections, Invade its forces) is left out; in contested ground, so is one refused
 * only for that. While an invasion of the place is being assembled, every row waits for it: any
 * other order would close it.
 */
export function orderRows(scenario: Scenario, offers: readonly ActionOffer[], leave: readonly string[] = [], contested = false, invading = false): readonly OrderRow[] {
  return offers
    .filter((offer) => !leave.includes(offer.kind) && !(contested && !offer.availability.ok && contestedRefusals.has(offer.availability.refusal.code)))
    .sort((a, b) => rank(a.kind) - rank(b.kind))
    .map((offer): OrderRow => {
      const reason = invading ? t("card.invadeFirst") : offer.availability.ok ? undefined : refusalText(scenario, offer.availability.refusal);
      return { kind: offer.kind, label: actionLabel(offer.kind), main: mainKinds.has(offer.kind), offer, ...(reason === undefined ? {} : { reason }) };
    });
}

/** U2, U5: an aircraft's own card offers its flights and Disband; a general's, Sack. */
export function unitOrderRows(scenario: Scenario, view: GameState, unitId: UnitId, offers: readonly ActionOffer[]): readonly OrderRow[] {
  const air = unitKindIn(scenario, view.raised, unitId) === "air";
  const rows = orderRows(scenario, offers.filter((offer) => (air ? offer.kind !== "sack" : offer.kind === "sack")));
  if (!air) return rows;
  // An aircraft's default is the first mission its type lists: that row leads, as the main button; a rebase is the lesser order.
  const first = unitTypeIn(scenario, view.raised, unitId)?.air?.missions[0];
  const lead = rows.filter((row) => row.kind === first);
  return [...lead.map((row) => ({ ...row, main: true })), ...rows.filter((row) => row.kind !== first).map((row) => (row.main ? { ...row, main: false } : row))];
}

/** An aircraft's or general's card: what it is and where it stands. */
export function pieceFacts(scenario: Scenario, view: GameState, unitId: UnitId, territoryId: TerritoryId): string {
  const type = unitTypeIn(scenario, view.raised, unitId);
  return t("card.pieceAt", { place: territoryName(scenario, territoryId), type: type?.name ?? "" });
}

/** N10: what a general does to the dice, a sentence a fact, from the scenario's effects; undefined for any other unit. */
export function generalEffect(scenario: Scenario, view: GameState, unitId: UnitId): readonly string[] | undefined {
  const general = generalOf(scenario, view.raised, unitId);
  if (general === undefined) return undefined;
  const bonus = commandBonus(scenario, view.raised, unitId);
  const roll = (role: CombatRole): number => traitRollFor(scenario, general, role);
  const keys = {
    attack: { alone: "card.generalAttack", less: "card.generalLessAttack", more: "card.generalMoreAttack" },
    defence: { alone: "card.generalDefence", less: "card.generalLessDefence", more: "card.generalMoreDefence" }
  } as const satisfies Readonly<Record<CombatRole, Readonly<Record<"alone" | "less" | "more", MessageKey>>>>;
  const rallies = unitTypeIn(scenario, view.raised, unitId)?.effects.some((effect) => effect.kind === "rally") ?? false;
  const facts = [
    ...(bonus === 0 ? [] : [t("card.generalCommand", { bonus: signedTenths(bonus) })]),
    ...(["attack", "defence"] as const).flatMap((role) => {
      const value = roll(role);
      if (value === 0) return [];
      if (bonus === 0) return [t(keys[role].alone, { roll: signedTenths(value) })];
      return [value > 0 ? t(keys[role].more, { roll: signedTenths(value) }) : t(keys[role].less, { roll: tenths(-value) })];
    }),
    ...(rallies && !canRally(scenario, view.raised, unitId) ? [t("card.generalNoRally")] : [])
  ];
  const trait = scenario.generalTraits.find((candidate) => candidate.id === general.traitId);
  return [...(trait === undefined ? [] : [t("card.generalTrait", { trait: trait.name })]), ...(facts.length === 0 ? [t("card.generalNone")] : facts)];
}
