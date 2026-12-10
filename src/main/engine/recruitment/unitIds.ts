import { requireUnitType } from "../lookup";
import type {
  FactionId,
  GameState,
  RaisedUnitDefinition,
  Scenario,
  TerritoryId,
  TrainingItem,
  UnitId,
  UnitTypeId
} from "../types";

/**
 * Ids and records of units recruited or granted in play. A raised unit's id,
 * `r_<faction>_<type>_<serial>`, is only its name: what the unit is lives in its
 * `GameState.raised` record, which every rule reads. The serial counts the faction's units of the
 * type raised so far and is given when the unit appears, so a new unit's number never tells
 * another faction how many are still in training. Scenario ids are kebab-case, so the underscore
 * never occurs in them and the ids of different units never collide.
 */

const raisedPrefix = "r";
const trainingPrefix = "t";
const separator = "_";

export function raisedUnitId(factionId: FactionId, typeId: UnitTypeId, serial: number): UnitId {
  return [raisedPrefix, factionId, typeId, String(serial)].join(separator) as UnitId;
}

/**
 * The record of a unit raised in play: its id, faction, type, serial, and its type's
 * establishment as full strength. Undefined for a type that is never recruited.
 */
export function raisedRecord(
  scenario: Scenario,
  factionId: FactionId,
  typeId: UnitTypeId,
  serial: number
): RaisedUnitDefinition | undefined {
  const { recruit } = requireUnitType(scenario, typeId);
  if (recruit === undefined) return undefined;
  return {
    factionId,
    fullStrength: recruit.establishment,
    id: raisedUnitId(factionId, typeId, serial),
    serial,
    type: typeId
  };
}

/** The next serial for a faction's type: one past every serial its raised units of the type carry. */
export function nextRaisedSerial(raised: GameState["raised"], factionId: FactionId, typeId: UnitTypeId): number {
  const serials = Object.values(raised).flatMap((definition) =>
    definition.factionId === factionId && definition.type === typeId && definition.serial !== undefined
      ? [definition.serial]
      : []
  );
  return Math.max(0, ...serials) + 1;
}

/**
 * A unit in training has its own id, `t_<faction>_<type>_<territory>_<serial>`, numbered
 * among the faction's units of that type training in that territory only, so a recon of one
 * territory learns nothing of the others. It gets its `r_` id when training completes.
 */
export function trainingUnitId(
  training: readonly TrainingItem[],
  factionId: FactionId,
  typeId: UnitTypeId,
  territoryId: TerritoryId
): UnitId {
  const serials = training.flatMap((item) =>
    item.factionId === factionId && item.typeId === typeId && item.territoryId === territoryId
      ? [trainingSerial(item.unitId)]
      : []
  );
  return [trainingPrefix, factionId, typeId, territoryId, String(Math.max(0, ...serials) + 1)].join(
    separator
  ) as UnitId;
}

/** A training id's serial: its last part (a training item records no serial of its own). */
function trainingSerial(id: UnitId): number {
  return Number(id.split(separator).at(-1));
}

/**
 * What a recruited unit is, read back from its id, for naming one when no state is at hand: a
 * report line, or a unit still in training, which has no number yet. Rules never use this; they
 * read the `raised` record. Undefined for any other id.
 */
export function raisedFromId(scenario: Scenario, id: UnitId): RaisedUnitDefinition | undefined {
  const parts = id.split(separator);
  const [prefix, factionId, typeId] = parts as [string, FactionId, UnitTypeId];
  const raised = prefix === raisedPrefix && parts.length === 4;
  const training = prefix === trainingPrefix && parts.length === 5;
  if ((!raised && !training) || !scenario.index.factions.has(factionId)) return undefined;
  const recruit = scenario.index.unitTypes.get(typeId)?.recruit;
  const serial = Number(parts[3]);
  if (recruit === undefined || (raised && !(Number.isInteger(serial) && serial >= 1))) return undefined;
  return {
    factionId,
    fullStrength: recruit.establishment,
    id,
    ...(raised ? { serial } : {}),
    type: typeId
  };
}
