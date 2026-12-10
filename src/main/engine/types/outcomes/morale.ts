import type { FactionId, GeneralId, TerritoryId, UnitId } from "../../ids";

/** Morale and fatigue outcomes, owned by phase 9. */

/** A demoralized army recovered after a turn of rest. */
export interface RecoveredOutcome {
  readonly factionId: FactionId;
  readonly kind: "recovered";
  readonly territoryId: TerritoryId;
  readonly unitId: UnitId;
}

/** A general rallied the demoralized units of his army. */
export interface RalliedOutcome {
  readonly factionId: FactionId;
  readonly generalId: GeneralId;
  readonly kind: "rallied";
  readonly territoryId: TerritoryId;
  readonly unitIds: readonly UnitId[];
}

/** A unit's fatigue changed this turn; reaching the demoralizing level demoralizes it. */
export interface FatigueOutcome {
  readonly demoralized: boolean;
  readonly factionId: FactionId;
  readonly fatigue: number;
  readonly kind: "fatigue";
  readonly unitId: UnitId;
}

/** Every outcome of this area. Adding a kind here is all the union needs. */
export type MoraleTurnOutcome = RalliedOutcome | FatigueOutcome;
