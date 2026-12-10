import { replacementFromId } from "../generals/identity";
import { requireUnitType } from "../lookup";
import { raisedFromId } from "../recruitment/unitIds";
import type {
  GameState,
  RaisedUnitDefinition,
  Scenario,
  UnitDefinition,
  UnitId,
  UnitKind,
  UnitTypeDefinition
} from "../types";

/**
 * The one place a unit's definition, type and kind are looked up. A scenario unit is defined by
 * the scenario; a unit raised in play (recruited, granted, or a replacement general) by the
 * state's `raised` record, which gains it the turn it appears. Every unit on the board is one or
 * the other, so past validation the `require` forms are used and a miss is a programming error.
 */

/** The raised units a lookup reads: the state's record, or a whole state. */
type Raised = GameState["raised"];

/** A unit's definition, or undefined for an id that is not a unit in play (an order's untrusted id). */
export function findUnitDefinition(
  scenario: Scenario,
  raised: Raised,
  id: UnitId
): UnitDefinition | RaisedUnitDefinition | undefined {
  return scenario.index.units.get(id) ?? raised[id];
}

export function requireUnitDefinition(
  scenario: Scenario,
  raised: Raised,
  id: UnitId
): UnitDefinition | RaisedUnitDefinition {
  const definition = findUnitDefinition(scenario, raised, id);
  if (definition === undefined) throw new Error(`Invariant violated: unknown unit "${id}".`);
  return definition;
}

/** A unit's type, or undefined for an id that is not a unit in play. */
export function findTypeOfUnit(scenario: Scenario, raised: Raised, id: UnitId): UnitTypeDefinition | undefined {
  const definition = findUnitDefinition(scenario, raised, id);
  return definition === undefined ? undefined : requireUnitType(scenario, definition.type);
}

export function requireTypeOfUnit(scenario: Scenario, raised: Raised, id: UnitId): UnitTypeDefinition {
  return requireUnitType(scenario, requireUnitDefinition(scenario, raised, id).type);
}

/** What kind of piece a unit is. Aircraft and generals are units like any other. */
export function unitKind(scenario: Scenario, raised: Raised, id: UnitId): UnitKind {
  return requireTypeOfUnit(scenario, raised, id).kind;
}

/** Only ground units fight the ground battles. */
export function isGroundUnit(scenario: Scenario, raised: Raised, id: UnitId): boolean {
  return unitKind(scenario, raised, id) === "ground";
}

/** A general unit stands for a roster general and does not fight for men. */
export function isGeneralUnit(scenario: Scenario, raised: Raised, id: UnitId): boolean {
  return unitKind(scenario, raised, id) === "general";
}

/**
 * Whether a unit stands on the board through the ground steps, where it holds ground, defends
 * and counts for reinforcement: never an aircraft.
 */
export function onGroundBoard(scenario: Scenario, raised: Raised, id: UnitId): boolean {
  const kind = unitKind(scenario, raised, id);
  return kind === "ground" || kind === "general";
}

/** The range a unit moves in by air (its type's air range); undefined for a unit that moves on the ground. */
export function flightRange(scenario: Scenario, raised: Raised, id: UnitId): number | undefined {
  return requireTypeOfUnit(scenario, raised, id).air?.range;
}

/** What every unit has a definition for: scenario units and units raised in play. */
export type UnitIdentity = Pick<
  UnitDefinition,
  "designation" | "factionId" | "fullStrength" | "generalId" | "id" | "type"
> &
  Pick<RaisedUnitDefinition, "serial">;

/**
 * What a unit is, read from its id alone, for naming one when no state is at hand: a report line,
 * or a unit still in training, which has no record yet. Rules never use this; they read the
 * `raised` record through the lookups above.
 */
export function unitIdentityFromId(scenario: Scenario, id: UnitId): UnitIdentity {
  const identity = scenario.index.units.get(id) ?? raisedFromId(scenario, id) ?? replacementFromId(scenario, id);
  if (identity === undefined) throw new Error(`Invariant violated: unknown unit "${id}".`);
  return identity;
}
