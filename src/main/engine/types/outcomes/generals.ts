import type { FactionId, GeneralId, TerritoryId, UnitId } from "../../ids";
import type { SackOrder } from "../orders";

/** Generals' outcomes. */

/** A general died on the seeded roll after his army was destroyed or routed. */
export interface GeneralDiedOutcome {
  readonly factionId: FactionId;
  readonly generalId: GeneralId;
  readonly kind: "general-died";
  readonly territoryId: TerritoryId;
  readonly unitId: UnitId;
}

/** A Sack order removed a general. */
export interface GeneralSackedOutcome {
  readonly generalId: GeneralId;
  readonly kind: "general-sacked";
  readonly order: SackOrder;
}

/** The next general on the roster is due in the faction's seat territory. */
export interface ReplacementDueOutcome {
  readonly arrivesOnTurn: number;
  readonly factionId: FactionId;
  readonly generalId: GeneralId;
  readonly kind: "replacement-due";
}

/** The replacement general arrived as a unit in the seat territory. */
export interface ReplacementArrivedOutcome {
  readonly factionId: FactionId;
  readonly generalId: GeneralId;
  readonly kind: "replacement-arrived";
  readonly territoryId: TerritoryId;
  readonly unitId: UnitId;
}

/** Every outcome of this area. Adding a kind here is all the union needs. */
export type GeneralsTurnOutcome =
  GeneralDiedOutcome | GeneralSackedOutcome | ReplacementDueOutcome | ReplacementArrivedOutcome;
