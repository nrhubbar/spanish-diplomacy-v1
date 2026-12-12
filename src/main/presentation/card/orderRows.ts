import type { ActionKind, ActionOffer } from "../../engine/actions";
import { findTypeOfUnit, isGroundUnit, unitKind } from "../../engine/units/lookup";
import type { GameState, Refusal, Scenario, TerritoryId, UnitId, UnitState } from "../../engine/types";
import { type MessageKey, t } from "../../i18n";
import "../../i18n/en/card";
import { refusalText } from "../words/refusals";
import { contestedHere } from "./placeFacts";

/**
 * The order rows of a card, one button each with its one reason when refused, and what the units
 * left without an order will do.
 */

/**
 * What the place's units without an order will do: dig in (rest, when every one of
 * them is demoralized), or keep attacking in contested ground. Undefined when every one has an order.
 */
export function standingOrderText(
  scenario: Scenario,
  view: GameState,
  territoryId: TerritoryId,
  idle: readonly UnitState[]
): string | undefined {
  const kind = standingOrderKind(scenario, view, territoryId, idle);
  return kind === undefined ? undefined : t(standingKeys[kind]);
}

export type StandingKind = "attack" | "dig-in" | "rest";

const standingKeys = {
  attack: "card.standingAttack",
  "dig-in": "card.standingDigIn",
  rest: "card.standingRest"
} as const satisfies Readonly<Record<StandingKind, MessageKey>>;

const standingShortKeys = {
  attack: "card.noneAttack",
  "dig-in": "card.noneDigIn",
  rest: "card.noneRest"
} as const satisfies Readonly<Record<StandingKind, MessageKey>>;

/** What the place's units with no order do, as a kind; undefined when none of them fights on the ground. */
export function standingOrderKind(
  scenario: Scenario,
  view: GameState,
  territoryId: TerritoryId,
  idle: readonly UnitState[]
): StandingKind | undefined {
  const fighting = idle.filter((unit) => isGroundUnit(scenario, view.raised, unit.id));
  if (fighting.length === 0) return undefined;
  if (contestedHere(scenario, view, territoryId)) return "attack";
  return fighting.every((unit) => unit.morale.demoralized) ? "rest" : "dig-in";
}

/** What No order yet's units do, beside its heading: "they dig in". */
export function standingShort(kind: StandingKind): string {
  return t(standingShortKeys[kind]);
}

/**
 * One order row of the card (one button per row, its icon then its word): an action,
 * its words, and why it is greyed.
 */
export interface OrderRow {
  readonly kind: ActionKind;
  readonly label: string;
  /** The order most often given here, drawn as the main button. */
  readonly main: boolean;
  readonly offer: ActionOffer;
  readonly reason?: string;
}

/** The words of each kind. A new kind of action fails to compile until it is given its words. */
const actionKeys = {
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
} as const satisfies Readonly<Record<ActionKind, MessageKey>>;

/**
 * Where each kind's row stands: moving first, then the missions, then what stays, then what is
 * lost. The missions share one place, so they keep the order the offers come in, which is the
 * order the aircraft's type lists them (the first is the default).
 */
const rowRank = {
  move: 0,
  withdraw: 1,
  invade: 2,
  reinforce: 3,
  patrol: 4,
  support: 4,
  raid: 4,
  recon: 4,
  "dig-in": 5,
  replenish: 6,
  recruit: 7,
  build: 8,
  disband: 9,
  sack: 10
} as const satisfies Readonly<Record<ActionKind, number>>;

/** The orders most often given from a place, drawn as its main buttons. */
const mainKinds: ReadonlySet<ActionKind> = new Set(["move", "withdraw"]);

/** An action's name on its row. */
export function actionLabel(kind: ActionKind): string {
  return t(actionKeys[kind]);
}

const rowKeys: Partial<Readonly<Record<ActionKind, MessageKey>>> = {
  "dig-in": "card.rowDigIn",
  move: "card.rowMove",
  sack: "card.rowSack",
  support: "card.rowSupport"
};

/** An action's one word on its button; its card and headings keep the longer name (Air Support, Sack general). */
function rowLabel(kind: ActionKind): string {
  const key = rowKeys[kind];
  return key === undefined ? actionLabel(kind) : t(key);
}

/** Refusals the contested line already says (said once, on the place's card): their rows are left out there. */
const contestedRefusals: ReadonlySet<Refusal["code"]> = new Set([
  "move-in-contested-ground",
  "recruit-contested",
  "build-contested",
  "replenish-contested"
]);

/**
 * The card's order rows, in `rowRank`. A kind the card shows another way (Recruit and Build
 * have their own sections, Invade its forces) is left out; in contested ground, so is one refused
 * only for that. While an invasion of the place is being assembled, every row waits for it: any
 * other order would close it.
 */
export function orderRows(
  scenario: Scenario,
  offers: readonly ActionOffer[],
  leave: readonly ActionKind[] = [],
  contested = false,
  invading = false
): readonly OrderRow[] {
  return offers
    .filter(
      (offer) =>
        !leave.includes(offer.kind) &&
        !(contested && !offer.availability.ok && contestedRefusals.has(offer.availability.refusal.code))
    )
    .sort((a, b) => rowRank[a.kind] - rowRank[b.kind])
    .map((offer): OrderRow => {
      const reason = invading
        ? t("card.invadeFirst")
        : offer.availability.ok
          ? undefined
          : refusalText(scenario, offer.availability.refusal);
      return {
        kind: offer.kind,
        label: rowLabel(offer.kind),
        main: mainKinds.has(offer.kind),
        offer,
        ...(reason === undefined ? {} : { reason })
      };
    });
}

/** An aircraft's own card offers its flights and Disband; a general's, Sack. */
export function unitOrderRows(
  scenario: Scenario,
  view: GameState,
  unitId: UnitId,
  offers: readonly ActionOffer[]
): readonly OrderRow[] {
  const air = unitKind(scenario, view.raised, unitId) === "air";
  const rows = orderRows(
    scenario,
    offers.filter((offer) => (air ? offer.kind !== "sack" : offer.kind === "sack"))
  );
  if (!air) return rows;
  // An aircraft's default is the first mission its type lists: that row leads, as the main button; a rebase is the lesser order.
  const first = findTypeOfUnit(scenario, view.raised, unitId)?.air?.missions[0];
  const lead = rows.filter((row) => row.kind === first);
  return [
    ...lead.map((row) => ({ ...row, main: true })),
    ...rows.filter((row) => row.kind !== first).map((row) => (row.main ? { ...row, main: false } : row))
  ];
}
