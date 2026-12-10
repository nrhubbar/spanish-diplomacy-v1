import type { ActionOffer } from "../../engine/actions";
import type { Scenario, TerritoryId, UnitId } from "../../engine/types";
import {
  buildPieceCardView,
  buildPlaceCardView,
  type PieceCardView,
  type PlaceCardView
} from "../../presentation/card/placeCardView";
import type { PlanningSession } from "./draft";
import { defenderReach, offersHere, placeForces } from "./offers";
import { unitKey, unitOrderOf, unitsOrdered } from "./plan";
import { invadeAdding, invadeTicked } from "./ticks";

/**
 * The place card's view (`presentation/card/placeCardView.ts`) from the planning session: what the
 * player has ticked, ordered and sent, and the engine's answers the session keeps.
 */

/** Everything a place's card shows. `offers` is what the place offers now, when the caller has it already. */
export function placeCardView(
  scenario: Scenario,
  session: PlanningSession,
  territoryId: TerritoryId,
  offers: readonly ActionOffer[] = offersHere(scenario, session)
): PlaceCardView {
  const { draft, factionId, game } = session;
  const invading = offers.some((offer) => offer.kind === "invade");
  return buildPlaceCardView(scenario, {
    assembling: draft.cursor.proposal?.action === "invade",
    entries: draft.plan.entries,
    factionId,
    ...(invading
      ? {
          invasion: {
            adding: invadeAdding(scenario, session, territoryId).length,
            forces: placeForces(scenario, session, territoryId),
            picked: invadeTicked(scenario, session, territoryId)
          }
        }
      : {}),
    offers,
    ordered: unitsOrdered(draft.plan, "move", "withdraw", "replenish", "disband"),
    reach: (side) => defenderReach(scenario, session, territoryId, side),
    sent: game.ready.includes(factionId),
    state: game.state,
    territoryId,
    unitKey
  });
}

/** An aircraft's or general's own card. */
export function pieceCardView(
  scenario: Scenario,
  session: PlanningSession,
  territoryId: TerritoryId,
  unitId: UnitId
): PieceCardView {
  const order = unitOrderOf(session.draft.plan, unitId);
  return buildPieceCardView(scenario, {
    factionId: session.factionId,
    offers: offersHere(scenario, session),
    ...(order === undefined ? {} : { order }),
    state: session.game.state,
    territoryId,
    unitId,
    unitKey
  });
}
