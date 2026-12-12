import type { FactionId, TerritoryId, UnitId } from "../../ids";
import type { MoveLeg, MoveOrder, Order } from "../orders";
import type { RailShortage, Refusal } from "../refusals";

/** Move outcomes and order outcomes, owned by the movement and reveal phases. */

export type ValidationResult = { readonly ok: true } | { readonly ok: false; readonly refusal: Refusal };

/** Why a move failed to enter its destination. */
export type BounceCause =
  | { readonly kind: "standoff"; readonly opposingFactionIds: readonly FactionId[] }
  | { readonly kind: "held"; readonly holdingFactionIds: readonly FactionId[] }
  | { readonly kind: "head-on"; readonly opposingFactionIds: readonly FactionId[] };

export interface SuccessfulMoveOutcome {
  readonly kind: "successful-move";
  readonly order: MoveOrder;
}

export interface BouncedMoveOutcome {
  readonly cause: BounceCause;
  readonly kind: "bounced-move";
  readonly order: MoveOrder;
  /** Another faction took the origin, so the army fell back here instead of returning. */
  readonly retreatedTo?: TerritoryId;
}

/** Surrender: the army bounced and another faction holds its origin. */
export interface DisbandedMoveOutcome {
  readonly capturedByFactionId: FactionId;
  readonly cause: BounceCause;
  readonly kind: "disbanded-move";
  /** The army's men when it surrendered. */
  readonly men: number;
  readonly order: MoveOrder;
}

/** An impossible move; its army is disbanded. */
export interface InvalidOrderOutcome {
  readonly kind: "invalid-order";
  /** The men of the disbanded army. */
  readonly men: number;
  readonly order: MoveOrder;
  readonly refusal: Refusal;
}

/**
 * Step 1: an order other than a move that failed validation at reveal. Nothing is
 * disbanded, and anything it paid for is refunded.
 */
export interface RejectedOrderOutcome {
  readonly kind: "rejected-order";
  readonly order: Exclude<Order, MoveOrder>;
  readonly refusal: Refusal;
}

export interface NoMoveOutcome {
  readonly factionId: FactionId;
  readonly kind: "no-move";
  readonly unitId?: UnitId;
}

/** A move into territory its faction holds or controls; it always arrives. */
export interface ReinforcementArrivedOutcome {
  readonly kind: "reinforcement-arrived";
  readonly order: MoveOrder;
}

/** Why an army's move could not go this turn. */
export type HeldBackCause =
  | { readonly reason: "allowance" | "port-landings" | "amphibious-lane" | "cannot-fight" | "fleet-in-the-way" }
  | { readonly rail: RailShortage; readonly reason: "rail-full" };

/**
 * An army's move did not go. Its route was longer than its allowance, or the
 * boarding capital, the landing port or the sea lane had no room left this turn, or it has no
 * unit that can fight and was not joining its own side. The army
 * stays where it is and takes its standing order; nothing is disbanded.
 */
export type MoveHeldBackOutcome = HeldBackCause & {
  readonly factionId: FactionId;
  readonly from: TerritoryId;
  readonly kind: "move-held-back";
  readonly to: TerritoryId;
  readonly unitIds: readonly UnitId[];
};

/** An enemy army entered a territory the army was passing through; it stopped there and defends it. */
export interface MoveInterceptedOutcome {
  readonly byFactionIds: readonly FactionId[];
  readonly factionId: FactionId;
  readonly from: TerritoryId;
  readonly kind: "move-intercepted";
  readonly stoppedAt: TerritoryId;
  readonly to: TerritoryId;
  readonly unitIds: readonly UnitId[];
}

/** An army travelled by rail, by sea or on a march; `legs` is the whole route it was given. */
export interface MoveTransitOutcome {
  readonly factionId: FactionId;
  readonly from: TerritoryId;
  readonly kind: "move-transit";
  readonly legs: readonly MoveLeg[];
  readonly to: TerritoryId;
  readonly unitIds: readonly UnitId[];
}

/** Ships in a port taken this turn: lost with it. */
export interface ShipsLostOutcome {
  readonly factionId: FactionId;
  readonly kind: "ships-lost";
  readonly territoryId: TerritoryId;
  readonly unitIds: readonly UnitId[];
}

/** Ships in an ally's port when its Military Access ended: they put to sea, into the zone off it. */
export interface ShipsPutToSeaOutcome {
  readonly factionId: FactionId;
  readonly from: TerritoryId;
  readonly kind: "ships-put-to-sea";
  readonly to: TerritoryId;
  readonly unitIds: readonly UnitId[];
}

/** Every outcome of the movement area. Adding a kind here is all the union needs. */
export type MovementTurnOutcome =
  MoveHeldBackOutcome | MoveInterceptedOutcome | MoveTransitOutcome | ShipsLostOutcome | ShipsPutToSeaOutcome;
