import type { FactionId, TerritoryId, UnitId, UnitTypeId } from "../../ids";
import type { Resources } from "../economy";
import type { DisbandOrder, RecruitOrder, ReplenishOrder } from "../orders";
import type { Refusal } from "../refusals";

/** Recruit, training and Replenish outcomes. */

/** A Recruit order was paid and its unit began training. */
export interface TrainingStartedOutcome {
  readonly kind: "training-started";
  readonly order: RecruitOrder;
  readonly paid: Resources;
  readonly turnsLeft: number;
  /** The id the unit will have when it appears. */
  readonly unitId: UnitId;
}

/** Training paused because its territory became contested. */
export interface TrainingPausedOutcome {
  readonly factionId: FactionId;
  readonly kind: "training-paused";
  readonly territoryId: TerritoryId;
  readonly unitId: UnitId;
}

/** Training finished and the unit appeared; it cannot move this turn. */
export interface TrainingCompletedOutcome {
  readonly factionId: FactionId;
  readonly kind: "training-completed";
  readonly territoryId: TerritoryId;
  readonly typeId: UnitTypeId;
  readonly unitId: UnitId;
}

/** Step 1: a Recruit order failed at reveal, or its training was lost, and was refunded. */
export interface TrainingRefundedOutcome {
  readonly factionId: FactionId;
  readonly kind: "training-refunded";
  readonly refusal: Refusal;
  readonly refund: Resources;
  readonly territoryId: TerritoryId;
  readonly typeId: UnitTypeId;
}

/** Men (and morale) restored by a Replenish order. */
export interface ReplenishAppliedOutcome {
  readonly kind: "replenish-applied";
  readonly men: number;
  readonly order: ReplenishOrder;
  readonly paid: Resources;
  /** The unit's demoralization was cleared. */
  readonly recovered: boolean;
}

/** A battle cancelled the Replenish order; it was refunded. */
export interface ReplenishCancelledOutcome {
  readonly kind: "replenish-cancelled";
  readonly order: ReplenishOrder;
  readonly refusal: Refusal;
  readonly refund: Resources;
}

/** A unit its own side disbanded left the map. Public: everyone sees it is gone. */
export interface UnitDisbandedOutcome {
  readonly kind: "unit-disbanded";
  readonly order: DisbandOrder;
  readonly territoryId: TerritoryId;
  readonly unitId: UnitId;
}

/** Every outcome of this area. Adding a kind here is all the union needs. */
export type RecruitmentTurnOutcome =
  | TrainingStartedOutcome
  | TrainingPausedOutcome
  | TrainingCompletedOutcome
  | TrainingRefundedOutcome
  | ReplenishAppliedOutcome
  | ReplenishCancelledOutcome
  | UnitDisbandedOutcome;
