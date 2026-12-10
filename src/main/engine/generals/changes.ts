import { compareIds, replaceArmies } from "../board";
import { attackedThisTurn, demoralizedThisTurn } from "../d20/morale";
import type { Phase, TurnDraft } from "../phases/draft";
import type { FactionId, GameState, RalliedOutcome, SystemOutcome, UnitState } from "../types";
import { unitKind } from "../units/lookup";
import { bestGeneral, canRally } from "./command";
import { fallbackTerritory, generalDeaths } from "./deaths";
import { replacementRecord } from "./identity";

/**
 * Step 9, after the aircraft have landed: generals who must roll for their lives do, the best
 * general with each army rallies it, and replacements due next turn arrive.
 */
export const commandChanges: Phase = (draft) => replacementsArrive(rallyArmies(generalDeaths(draft)));

/**
 * The best general with each army rallies the units that started the turn demoralized and were
 * not demoralized again this turn. The army is ranked for the role it fought in this turn, so
 * the general whose +1 counted is the one who rallies.
 */
export const rallyArmies: Phase = (draft) => {
  const { scenario } = draft.input;
  const { raised } = draft.areaState;
  const generalUnits = Object.values(draft.armies).filter((unit) => unitKind(scenario, raised, unit.id) === "general");
  const places = [...new Set(generalUnits.map((unit) => `${unit.factionId}|${unit.territoryId}`))].sort(compareIds);
  const fresh = demoralizedThisTurn(draft);
  const attacked = attackedThisTurn(draft);
  const updates: UnitState[] = [];
  const events: RalliedOutcome[] = [];
  for (const place of places) {
    const [factionId, territoryId] = place.split("|") as [FactionId, UnitState["territoryId"]];
    const group = Object.values(draft.armies).filter(
      (other) => other.factionId === factionId && other.territoryId === territoryId
    );
    const here = generalUnits
      .filter((unit) => unit.factionId === factionId && unit.territoryId === territoryId)
      .map((unit) => unit.id);
    const role = group.some((other) => attacked.has(other.id)) ? "attack" : "defence";
    const best = bestGeneral(scenario, raised, here, role);
    if (best === undefined || !canRally(scenario, raised, best.unitId)) continue;
    const demoralized = group
      .filter(
        (other) =>
          other.morale.demoralized &&
          draft.input.start.units[other.id]?.morale.demoralized === true &&
          !fresh.has(other.id)
      )
      .sort((a, b) => compareIds(a.id, b.id));
    if (demoralized.length === 0) continue;
    updates.push(...demoralized.map((other) => ({ ...other, morale: { demoralized: false, quietTurns: 0 } })));
    events.push({
      factionId,
      generalId: best.general.id,
      kind: "rallied",
      territoryId,
      unitIds: demoralized.map((other) => other.id)
    });
  }
  return { ...draft, armies: replaceArmies(draft.armies, updates), events: [...draft.events, ...events] };
};

/**
 * Replacement generals due to start next turn appear in their faction's fallback territory
 * (with `replacementTurns` 1, the one called this turn). One the faction has no ground for waits.
 */
export const replacementsArrive: Phase = (draft) => {
  const ground = { control: draft.control.control, subTerritories: draft.areaState.subTerritories };
  const next = draft.input.start.turnNumber + 1;
  let result: TurnDraft = draft;
  for (const [factionId, entry] of Object.entries(draft.areaState.generals) as [
    FactionId,
    GameState["generals"][FactionId]
  ][]) {
    if (!entry.pending.some((pending) => pending.arrivesOnTurn <= next)) continue;
    const territoryId = fallbackTerritory(draft.input.scenario, ground, factionId);
    if (territoryId === undefined) continue;
    result = arriveAt(result, factionId, territoryId);
  }
  return result;
};

/** A faction's due replacements, placed in one territory and taken off its pending list. */
function arriveAt(draft: TurnDraft, factionId: FactionId, territoryId: UnitState["territoryId"]): TurnDraft {
  const { scenario, start } = draft.input;
  const next = start.turnNumber + 1;
  const entry = draft.areaState.generals[factionId];
  if (entry === undefined) return draft;
  let { armies, raised } = { armies: draft.armies, raised: draft.areaState.raised };
  const events: SystemOutcome[] = [];
  for (const pending of entry.pending.filter((candidate) => candidate.arrivesOnTurn <= next)) {
    const definition = replacementRecord(scenario, pending.generalId);
    if (definition === undefined || armies[definition.id] !== undefined || scenario.index.units.has(definition.id))
      continue;
    raised = { ...raised, [definition.id]: definition };
    const unit: UnitState = {
      factionId,
      fatigue: 0,
      id: definition.id,
      morale: { demoralized: false, quietTurns: 0 },
      strength: definition.fullStrength,
      territoryId
    };
    armies = replaceArmies(armies, [unit]);
    events.push({ factionId, generalId: pending.generalId, kind: "replacement-arrived", territoryId, unitId: unit.id });
  }
  const pending = entry.pending.filter((candidate) => candidate.arrivesOnTurn > next);
  return {
    ...draft,
    armies,
    events: [...draft.events, ...events],
    areaState: {
      ...draft.areaState,
      generals: { ...draft.areaState.generals, [factionId]: { ...entry, pending } },
      raised
    }
  };
}
