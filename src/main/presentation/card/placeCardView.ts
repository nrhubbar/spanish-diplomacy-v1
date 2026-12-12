import type { ActionKind, ActionOffer, ForceOffer } from "../../engine/actions";
import type { ReachableDefence } from "../../engine/d20/reach";
import type { FactionId, GameState, Scenario, TerritoryId, UnitId, UnitState } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/card";
import { type DieEffect, dieEffects } from "../battle/dieEffects";
import { roleOf, standingBanner, type StandingRoleKind, type StandingSides, standingSides } from "../battle/standing";
import type { PlanEntryShape, PlanKeyShape } from "../orders/feedback";
import { orderGroups, type OrderRow as GivenRow } from "../orders/orderList";
import { isSeaZone } from "../../engine/lookup";
import { listNames, territoryName, unitName } from "../words/names";
import { countText, enemySides, groundHere, type SideForces } from "./forces";
import { type OrderRow, orderRows, type StandingKind, standingOrderKind, unitOrderRows } from "./orderRows";
import { type Fact, factGrid, placeFacts, type PlaceFacts, placeModifiers } from "./placeFacts";
import { pieceFacts } from "./unitFacts";
import { unitOrderText, unitsHere } from "./unitRows";

/**
 * Everything a place's card shows, built in one place so the card only lays it out: who holds
 * it, the facts grid, the other sides' forces, the viewer's units and orders, Recruit and Build,
 * and an invasion. The planning state supplies what only it knows (`PlaceCardInput`), through
 * `state/planning/placeCardView.ts`.
 */

/** What the planning state knows about the place that the board alone does not. */
export interface PlaceCardInput {
  /** Whether the forces of an invasion of this place are being picked now. */
  readonly assembling: boolean;
  readonly entries: readonly PlanEntryShape[];
  readonly factionId: FactionId;
  /** Present when the place offers Invade: the forces that can reach it and which units are ticked. */
  readonly invasion?: {
    /** How many ticked units Give the order would send (those not already ordered there). */
    readonly adding: number;
    readonly forces: readonly ForceOffer[];
    readonly picked: ReadonlySet<UnitId>;
  };
  /** What the place offers now. */
  readonly offers: readonly ActionOffer[];
  /** The units with an order that takes them out of the standing order (a move, withdrawal, replenishing, disbanding). */
  readonly ordered: ReadonlySet<UnitId>;
  /** What another side could bring into the place this turn. */
  readonly reach: (factionId: FactionId) => ReachableDefence;
  /** The orders have gone to the host: the place is read, not ordered. */
  readonly sent: boolean;
  readonly state: GameState;
  readonly territoryId: TerritoryId;
  readonly unitKey: (unitId: UnitId) => PlanKeyShape;
}

/** One other side's forces: its figures, where more could join from, and its units. */
export interface EnemySideView extends SideForces {
  /** The places more could join from this turn, as a list, or that none could. */
  readonly couldJoin: string;
  /** The most it could defend with: its defence and all that could join. */
  readonly mostDefence: number;
  /** Its part in a standing battle here. */
  readonly role?: StandingRoleKind;
  /** Its ground units, as small cards. */
  readonly unitList: readonly UnitState[];
  /** The label of its small cards. */
  readonly unitsLabel: string;
}

/** The other sides' forces, with the line their closed fold shows. */
export interface EnemyForcesView {
  readonly count: string;
  readonly sides: readonly EnemySideView[];
}

/** An invasion of the place being assembled in its card. */
export interface InvasionView {
  /** How many ticked units Give the order would send. */
  readonly adding: number;
  /** "3 of 7 ticked". */
  readonly count: string;
  readonly forces: readonly ForceOffer[];
  readonly picked: ReadonlySet<UnitId>;
  /** What changes the die for an attack on the place, when the forecast has nothing better. */
  readonly placeDie: readonly DieEffect[];
  readonly ticked: number;
}

export interface PlaceCardView {
  readonly enemy?: EnemyForcesView;
  readonly facts: PlaceFacts;
  readonly grid: readonly Fact[];
  readonly invasion?: InvasionView;
  /** The given orders that touch the place, apart from those of its own units (which the Units section shows). */
  readonly ordersHere: readonly GivenRow<PlanKeyShape>[];
  /** Recruit and Build, each when the place offers it and contested ground has not ruled it out. */
  readonly production: readonly ("recruit" | "build")[];
  /** The order buttons. */
  readonly rows: readonly OrderRow[];
  /** The place is a sea zone: nobody holds it, and it has no economy rows. */
  readonly sea: boolean;
  readonly sent: boolean;
  /** The banner of a standing battle here. */
  readonly standing?: { readonly note: string; readonly roles: StandingSides; readonly text: string };
  /** What the units with no order will do. */
  readonly standingKind?: StandingKind;
  readonly territoryId: TerritoryId;
  /** The viewer's units here. */
  readonly units: readonly UnitState[];
}

function enemyForces(scenario: Scenario, input: PlaceCardInput, roles?: StandingSides): EnemyForcesView | undefined {
  const { factionId, reach, state, territoryId } = input;
  const sides = enemySides(scenario, state, factionId, territoryId).map((side): EnemySideView => {
    const { defence, from } = reach(side.factionId);
    const role = roleOf(roles, side.factionId);
    return {
      ...side,
      couldJoin: from.length === 0 ? t("card.couldJoinNone") : listNames(from.map((id) => territoryName(scenario, id))),
      mostDefence: side.defence + defence,
      ...(role === undefined ? {} : { role }),
      unitList: groundHere(scenario, state, territoryId, side.factionId),
      unitsLabel: t("card.enemyUnits", { side: side.side })
    };
  });
  if (sides.length === 0) return undefined;
  const sum = (value: (side: EnemySideView) => number): number => sides.reduce((total, side) => total + value(side), 0);
  const values = t("card.attackDefence", { attack: sum((side) => side.attack), defence: sum((side) => side.defence) });
  const count = t("card.enemyCount", {
    count: countText(
      sum((side) => side.units),
      sum((side) => side.ships)
    ),
    most: sum((side) => side.mostDefence),
    values
  });
  return { count, sides };
}

function invasionOf(scenario: Scenario, input: PlaceCardInput): InvasionView | undefined {
  if (input.invasion === undefined) return undefined;
  const { adding, forces, picked } = input.invasion;
  const total = forces.reduce((sum, force) => sum + force.unitIds.length, 0);
  const ticked = forces.reduce((sum, force) => sum + force.unitIds.filter((id) => picked.has(id)).length, 0);
  return {
    adding,
    count: t("card.invadeTicked", { count: ticked, total }),
    forces,
    picked,
    placeDie: dieEffects(scenario, placeModifiers(scenario, input.state, input.territoryId)).effects,
    ticked
  };
}

/** The given orders that touch the place, less those only of its own units. */
function ordersTouching(
  scenario: Scenario,
  input: PlaceCardInput,
  units: readonly UnitState[]
): readonly GivenRow<PlanKeyShape>[] {
  const { entries, factionId, state, territoryId, unitKey } = input;
  const own = new Set(units.map((unit) => unitKey(unit.id)));
  return orderGroups(scenario, state, factionId, entries)
    .flatMap((group) => group.rows)
    .filter((row) => row.places.includes(territoryId) && !row.keys.every((key) => own.has(key)));
}

/** Recruit and Build have sections of their own, and Invade its forces; Reinforce too where Invade sends them. */
function rowsLeftOut(invading: boolean): readonly ActionKind[] {
  return ["recruit", "build", "invade", ...(invading ? (["reinforce"] as const) : [])];
}

export function buildPlaceCardView(scenario: Scenario, input: PlaceCardInput): PlaceCardView {
  const { factionId, offers, state, territoryId } = input;
  const facts = placeFacts(scenario, state, factionId, territoryId);
  const contested = facts.contested !== undefined;
  const roles = standingSides(scenario, state, territoryId);
  const units = unitsHere(state, factionId, territoryId);
  const invading = offers.some((offer) => offer.kind === "invade");
  const enemy = enemyForces(scenario, input, roles);
  const invasion = invading ? invasionOf(scenario, input) : undefined;
  const standingKind = standingOrderKind(
    scenario,
    state,
    territoryId,
    units.filter((unit) => !input.ordered.has(unit.id))
  );
  return {
    ...(enemy === undefined ? {} : { enemy }),
    facts,
    grid: factGrid(scenario, state, factionId, territoryId),
    ...(invasion === undefined ? {} : { invasion }),
    ordersHere: ordersTouching(scenario, input, units),
    production: (["recruit", "build"] as const).filter(
      (kind) =>
        orderRows(
          scenario,
          offers.filter((offer) => offer.kind === kind),
          [],
          contested
        ).length > 0
    ),
    rows: orderRows(scenario, offers, rowsLeftOut(invading), contested, input.assembling),
    sea: isSeaZone(scenario, territoryId),
    sent: input.sent,
    ...(roles === undefined ? {} : { standing: { ...standingBanner(scenario, roles), roles } }),
    ...(standingKind === undefined ? {} : { standingKind }),
    territoryId,
    units
  };
}

/** An aircraft's or general's own card: what it is, its order with the key that removes it, and its order rows. */
export interface PieceCardView {
  readonly facts: string;
  readonly order?: { readonly key: PlanKeyShape; readonly name: string; readonly text: string };
  readonly rows: readonly OrderRow[];
}

/** A piece's card. Another side's piece (opened from the enemy forces) shows what it is only. */
export function buildPieceCardView(
  scenario: Scenario,
  input: Pick<PlaceCardInput, "factionId" | "offers" | "state" | "territoryId" | "unitKey"> & {
    readonly order?: PlanEntryShape["order"];
    readonly unitId: UnitId;
  }
): PieceCardView {
  const { factionId, offers, order, state, territoryId, unitId } = input;
  const own = state.units[unitId]?.factionId === factionId;
  const text = own ? unitOrderText(scenario, order) : undefined;
  return {
    facts: pieceFacts(scenario, state, unitId, territoryId),
    ...(text === undefined ? {} : { order: { key: input.unitKey(unitId), name: unitName(scenario, unitId), text } }),
    rows: own ? unitOrderRows(scenario, state, unitId, offers) : []
  };
}
