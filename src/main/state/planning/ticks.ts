import { groundOf } from "../../engine/actions";
import type { Scenario, TerritoryId, UnitId, UnitState } from "../../engine/types";
import { isAircraft } from "./air";
import type { PlanningSession } from "./draft";
import { movesOf, unitKey } from "./plan";

/**
 * Which units the open card has ticked: a place's own, those already ordered into it, and those
 * ticked to send there. Read by the card, the map's glow and the transitions alike.
 */

/** The territory a cursor is about: its place, or where its unit stands. */
export function placeOf(session: Pick<PlanningSession, "draft" | "game">): TerritoryId | undefined {
  const subject = session.draft.cursor.subject;
  if (subject === undefined) return undefined;
  return subject.kind === "place" ? subject.territoryId : session.game.state.units[subject.unitId]?.territoryId;
}

/** The faction's units in a territory: all of them, or only those that stand on the ground (aircraft fly from their own rows). */
function unitsIn(session: PlanningSession, territoryId: TerritoryId, groundOnly?: Scenario): readonly UnitState[] {
  return Object.values(session.game.state.units).filter(
    (unit) =>
      unit.factionId === session.factionId &&
      unit.territoryId === territoryId &&
      (groundOnly === undefined || !isAircraft(groundOnly, session.game.state, unit.id))
  );
}

/**
 * The units a place's next order applies to, the ones ticked in its card (and
 * glowing on the map). None until the player ticks them (opening a place
 * unticks every unit); aircraft and generals are units like the rest, so a ticked aircraft counts too.
 */
export function placeUnitIds(session: PlanningSession): readonly UnitId[] {
  const { chosenUnitIds, subject } = session.draft.cursor;
  if (subject?.kind !== "place" || chosenUnitIds === undefined) return [];
  return unitsIn(session, subject.territoryId)
    .map((unit) => unit.id)
    .filter((id) => chosenUnitIds.includes(id));
}

/**
 * The units already ordered into an enemy or contested place, which its
 * Invade section shows ticked. They are the ground units whose Move or Withdraw in the plan goes
 * to the place (what the combined forecast counts, `operationOn`); a unit ordered elsewhere is not
 * one. Nothing on a place the faction holds: that is Reinforce.
 */
export function pretickedIds(
  scenario: Scenario,
  session: PlanningSession,
  territoryId: TerritoryId
): readonly UnitId[] {
  const {
    factionId,
    game: { state }
  } = session;
  if (groundOf(state, factionId, territoryId) === "friendly") return [];
  const ids = movesOf(session.draft.plan).flatMap((order) => {
    const unit = state.units[order.unitId];
    return order.to === territoryId && unit?.factionId === factionId && !isAircraft(scenario, state, order.unitId)
      ? [order.unitId]
      : [];
  });
  return [...new Set(ids)];
}

/** The units ticked for the next Give the order of an open invasion: those not already ordered into the place. */
export function invadeAdding(
  scenario: Scenario,
  session: PlanningSession,
  territoryId: TerritoryId
): readonly UnitId[] {
  const { proposal } = session.draft.cursor;
  if (
    proposal?.action !== "invade" ||
    proposal.subject.kind !== "place" ||
    proposal.subject.territoryId !== territoryId
  )
    return [];
  const ordered = pretickedIds(scenario, session, territoryId);
  return proposal.unitIds.filter((id) => !ordered.includes(id));
}

/** The units an open place's Invade section shows ticked: those already ordered there (`pretickedIds`), and those ticked since for the next Give the order. */
export function invadeTicked(
  scenario: Scenario,
  session: PlanningSession,
  territoryId: TerritoryId
): ReadonlySet<UnitId> {
  const { proposal } = session.draft.cursor;
  const adding =
    proposal?.action === "invade" && proposal.subject.kind === "place" && proposal.subject.territoryId === territoryId
      ? proposal.unitIds
      : [];
  return new Set([...pretickedIds(scenario, session, territoryId), ...adding]);
}

/** The units Tick all ticks: every unit of the side on the ground there with no order yet (aircraft fly from their own rows). */
export function tickableUnitIds(scenario: Scenario, session: PlanningSession): readonly UnitId[] {
  const { subject } = session.draft.cursor;
  if (subject?.kind !== "place") return [];
  // Tick all is No order yet's, so a unit with an order stays out of it.
  const ordered = new Set(session.draft.plan.entries.map((entry) => entry.key));
  return unitsIn(session, subject.territoryId, scenario)
    .map((unit) => unit.id)
    .filter((id) => !ordered.has(unitKey(id)));
}

/**
 * The units an order would apply to now, the ones the map glows: the open proposal's, or the
 * place's (`placeUnitIds`). While a place's invasion is open in its card, both: the ticks of its
 * own units and of the forces sent in.
 */
export function selectedUnitIdsOf(session: PlanningSession): readonly UnitId[] {
  const { proposal } = session.draft.cursor;
  if (proposal?.action === "invade") return [...placeUnitIds(session), ...proposal.unitIds];
  if (proposal !== undefined) return proposal.unitIds;
  return placeUnitIds(session);
}
