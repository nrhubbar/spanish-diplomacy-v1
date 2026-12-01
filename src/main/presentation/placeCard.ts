import type { ActionKind, ActionOffer } from "../engine/actions";
import { generalOf, isGroundUnit, unitKindIn, unitTypeIn } from "../engine/air/pieces";
import { canRally, commandBonus, traitRollFor } from "../engine/generals/command";
import { subTerritoryYield } from "../engine/economy/income";
import { sumResources } from "../engine/economy/resources";
import { heldBy, holdersIn, isContested, isPartitioned, subTerritoriesOf } from "../engine/partition/holders";
import { worksRoll } from "../engine/works";
import type { CombatRole, FactionId, GameState, Order, Scenario, TerritoryId, UnitId, UnitState } from "../engine/types";
import { type MessageKey, t } from "../i18n";
import "../i18n/en/card";
import { armyFigures, groupFigures } from "./army";
import { amountText } from "./economy";
import { signedTenths, tenths } from "./numbers";
import { refusalText } from "./refusals";
import { factionName, territoryName, unitName } from "./text";

/**
 * U-5, U-25: the place card's words. One line of facts, a forces line for each side, the units
 * Choose units lists, what units left alone will do, and the actions as big buttons with their
 * one reason when refused. Contested ground is said here and nowhere else.
 */

/** What the place's facts line says, and the contested line when it applies. */
export interface PlaceFacts {
  readonly contested?: string;
  readonly facts: readonly string[];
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

function holderFact(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): string {
  const control = view.control[territoryId];
  if (control === undefined) return t("card.heldByNone");
  if (control.kind === "contested") {
    if (!isPartitioned(scenario)) return t("card.contestedShort");
    const own = heldBy(scenario, view.subTerritories, territoryId, factionId).length;
    return t("card.districtsHeld", { own, total: subTerritoriesOf(scenario, territoryId).length });
  }
  return control.factionId === factionId ? t("card.yours") : t("card.heldBy", { side: factionName(scenario, control.factionId) });
}

/** $2: what the place pays its one holder a turn; undefined without an economy, a holder, or while contested. */
function paysFact(scenario: Scenario, view: GameState, territoryId: TerritoryId): string | undefined {
  if (scenario.rules.economy === "none") return undefined;
  const holders = holdersIn(scenario, view.subTerritories, territoryId);
  const [holder] = holders;
  if (holder === undefined || holders.length > 1) return undefined;
  const total = sumResources(...subTerritoriesOf(scenario, territoryId).flatMap((sub) => {
    const site = view.subTerritories[sub.id];
    return site === undefined ? [] : [subTerritoryYield(scenario, site)];
  }));
  if (!scenario.resources.some((resource) => (total[resource.id] ?? 0) !== 0)) return t("card.paysNothing");
  const amount = amountText(scenario, total, ", ");
  return t("card.pays", { amount });
}

/** R8: the works there, "Dug in 2 (+4)", named for another side's. */
function worksFact(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): string | undefined {
  const works = view.fortification[territoryId];
  if (works === undefined || works.level <= 0) return undefined;
  const bonus = worksRoll(scenario, works.level);
  return works.factionId === factionId
    ? t("card.dugIn", { bonus, level: works.level })
    : t("card.dugInBy", { bonus, level: works.level, side: factionName(scenario, works.factionId) });
}

export function placeFacts(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): PlaceFacts {
  const contested = contestedHere(scenario, view, territoryId);
  const facts = [holderFact(scenario, view, factionId, territoryId), worksFact(scenario, view, factionId, territoryId), contested ? undefined : paysFact(scenario, view, territoryId)]
    .flatMap((fact) => (fact === undefined ? [] : [fact]));
  if (!contested) return { facts };
  return { contested: scenario.rules.economy === "none" ? t("card.contestedShort") : t("card.contested"), facts };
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

/** One unit of Choose units: its name, what it is, and its order when it has one. */
export interface UnitRow {
  readonly detail: string;
  readonly name: string;
  readonly order?: string;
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
    return { detail: unitDetail(scenario, view, unit), name: unitName(scenario, unit.id), ...(order === undefined ? {} : { order }), unitId: unit.id };
  });
}

/**
 * O5, U-16: what the place's units without an order will do: dig in (rest, when every one of
 * them is demoralized), or keep attacking in contested ground. Undefined when every one has an order.
 */
export function standingOrderText(scenario: Scenario, view: GameState, territoryId: TerritoryId, idle: readonly UnitState[]): string | undefined {
  const fighting = idle.filter((unit) => isGroundUnit(scenario, view.raised, unit.id));
  if (fighting.length === 0) return undefined;
  if (contestedHere(scenario, view, territoryId)) return t("card.standingAttack");
  return fighting.every((unit) => unit.morale.demoralized) ? t("card.standingRest") : t("card.standingDigIn");
}

/** One big button of the card: an action, its words, and why it is greyed. */
export interface ActionButton {
  readonly kind: ActionKind;
  readonly label: string;
  /** Shown first; the rest go under More. */
  readonly main: boolean;
  readonly offer: ActionOffer;
  readonly reason?: string;
}

const actionKeys = {
  build: "card.actionBuild",
  disband: "card.actionDisband",
  "dig-in": "card.actionDigIn",
  fly: "card.actionFly",
  invade: "card.actionInvade",
  move: "card.actionMove",
  recruit: "card.actionRecruit",
  reinforce: "card.actionReinforce",
  replenish: "card.actionReplenish",
  sack: "card.actionSack",
  withdraw: "card.actionWithdraw"
} as const satisfies Readonly<Record<ActionKind, MessageKey>>;

/** The order of the buttons: the main ones first, then those under More. */
const actionOrder: readonly ActionKind[] = ["move", "withdraw", "invade", "fly", "sack", "dig-in", "recruit", "build", "replenish", "reinforce", "disband"];
const mainKinds: ReadonlySet<ActionKind> = new Set(["move", "withdraw", "invade", "fly", "sack", "dig-in", "recruit", "build"]);

/** An action's name on its button. */
export function actionLabel(kind: ActionKind): string {
  return t(actionKeys[kind]);
}

/** Refusals the contested line already says (U-16: said once, on the place's card): their buttons are left out there. */
const contestedRefusals: ReadonlySet<string> = new Set(["move-in-contested-ground", "recruit-contested", "build-contested", "replenish-contested"]);

/**
 * The card's buttons, main first. An action the card shows another way (an aircraft's Fly, a
 * general's Sack) is left to its row; in contested ground, so is one refused only for that.
 */
export function actionButtons(scenario: Scenario, offers: readonly ActionOffer[], leave: readonly ActionKind[] = [], contested = false): readonly ActionButton[] {
  return offers
    .filter((offer) => !leave.includes(offer.kind) && !(contested && !offer.availability.ok && contestedRefusals.has(offer.availability.refusal.code)))
    .sort((a, b) => actionOrder.indexOf(a.kind) - actionOrder.indexOf(b.kind))
    .map((offer): ActionButton => ({
      kind: offer.kind,
      label: actionLabel(offer.kind),
      main: mainKinds.has(offer.kind),
      offer,
      ...(offer.availability.ok ? {} : { reason: refusalText(scenario, offer.availability.refusal) })
    }));
}

/** An aircraft or general standing here, as a row that opens its own card. */
export interface PieceRow {
  readonly detail: string;
  readonly name: string;
  readonly unitId: UnitId;
}

/** The faction's aircraft and generals in the place. */
export function pieceRows(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId, orderOf: (unitId: UnitId) => Order | undefined): readonly PieceRow[] {
  return Object.values(view.units)
    .filter((unit) => unit.factionId === factionId && unit.territoryId === territoryId)
    .flatMap((unit) => {
      const kind = unitKindIn(scenario, view.raised, unit.id);
      if (kind !== "air" && kind !== "general") return [];
      const type = unitTypeIn(scenario, view.raised, unit.id);
      const order = unitOrderText(scenario, orderOf(unit.id));
      const detail = order ?? (kind === "air" ? t("card.aircraftIdle", { type: type?.name ?? "" }) : t("card.general"));
      return [{ detail, name: unitName(scenario, unit.id), unitId: unit.id }];
    });
}

/** U2, U5: an aircraft's card offers Fly and Disband; a general's, Sack. */
export function unitCardButtons(scenario: Scenario, view: GameState, unitId: UnitId, offers: readonly ActionOffer[]): readonly ActionButton[] {
  const keep: readonly ActionKind[] = unitKindIn(scenario, view.raised, unitId) === "air" ? ["fly", "disband"] : ["sack"];
  return actionButtons(scenario, offers.filter((offer) => keep.includes(offer.kind)));
}

/** An aircraft's or general's card: what it is and where it stands. */
export function pieceFacts(scenario: Scenario, view: GameState, unit: UnitState): string {
  const type = unitTypeIn(scenario, view.raised, unit.id);
  return t("card.pieceAt", { place: territoryName(scenario, unit.territoryId), type: type?.name ?? "" });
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
