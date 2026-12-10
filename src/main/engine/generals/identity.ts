import { requireGeneral } from "../lookup";
import { findUnitDefinition } from "../units/lookup";
import type { GameState, GeneralDefinition, GeneralId, RaisedUnitDefinition, Scenario, UnitId } from "../types";

/** A replacement general's unit id is his roster id behind this prefix. */
const generalUnitPrefix = "general-";

/** The unit id a replacement general takes. */
export function generalUnitId(generalId: GeneralId): UnitId {
  return `${generalUnitPrefix}${generalId}` as UnitId;
}

/**
 * A replacement general's record: a unit of the scenario's general type, as strong as the
 * scenario's own general units. Undefined without a general type.
 */
export function replacementRecord(scenario: Scenario, generalId: GeneralId): RaisedUnitDefinition | undefined {
  const general = requireGeneral(scenario, generalId);
  const type = scenario.unitTypes.find((candidate) => candidate.kind === "general");
  if (type === undefined) return undefined;
  const model = scenario.units.find((unit) => unit.type === type.id);
  return {
    factionId: general.factionId,
    fullStrength: model?.fullStrength ?? 1,
    generalId,
    id: generalUnitId(generalId),
    type: type.id
  };
}

/**
 * A replacement general's record read back from his unit id, for naming him when no state is at
 * hand (a report line). Rules read the `raised` record. Undefined for any other id.
 */
export function replacementFromId(scenario: Scenario, id: UnitId): RaisedUnitDefinition | undefined {
  if (!id.startsWith(generalUnitPrefix)) return undefined;
  const generalId = id.slice(generalUnitPrefix.length) as GeneralId;
  return scenario.index.generals.has(generalId) ? replacementRecord(scenario, generalId) : undefined;
}

/** The roster general a general unit stands for; undefined for any other unit. */
export function generalOf(scenario: Scenario, raised: GameState["raised"], id: UnitId): GeneralDefinition | undefined {
  const generalId = findUnitDefinition(scenario, raised, id)?.generalId;
  return generalId === undefined ? undefined : scenario.index.generals.get(generalId);
}
