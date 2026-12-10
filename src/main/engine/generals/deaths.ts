import { heldWholeByAnother, territoriesWithin } from "../air/pieces";
import { compareIds, removeArmies, replaceArmies } from "../board";
import { dieFaces, pick } from "../dice";
import { requireFaction } from "../lookup";
import { holdsWhole } from "../partition/holders";
import type { Phase, TurnDraft } from "../phases/draft";
import type {
  BattleSide,
  FactionId,
  GameState,
  GeneralId,
  Scenario,
  SystemOutcome,
  TerritoryId,
  UnitId,
  UnitState
} from "../types";
import { findUnitDefinition, onGroundBoard, unitKind } from "../units/lookup";
import { callReplacement, fieldedGenerals } from "./roster";

/** A general who must roll for his life this turn. */
interface AtRisk {
  readonly alone: boolean;
  readonly generalId: GeneralId;
  readonly unit: UnitState;
}

/**
 * Step 9: a general whose army was destroyed or routed, or who stood alone in ground the enemy
 * took or stands in, rolls on the `general-death` stream and dies at or under the scenario's
 * `deathRoll`. A survivor stays with his side, or goes to the fallback territory when he must
 * leave. Each death calls the next general on the roster.
 */
export const generalDeaths: Phase = (draft) => {
  const { scenario, start, streams } = draft.input;
  const ground = { control: draft.control.control, subTerritories: draft.areaState.subTerritories };
  const deathRoll = scenario.generalRules?.deathRoll ?? 0;
  const unavailable = fieldedGenerals(scenario, start.raised, Object.values(start.units));
  let generals = draft.areaState.generals;
  const events: SystemOutcome[] = [];
  const died: UnitId[] = [];
  const restored: UnitState[] = [];
  generalsAtRisk(draft).forEach(({ alone, generalId, unit }, deathIndex) => {
    const roll = pick(streams("general-death", deathIndex), dieFaces);
    const removed = draft.armies[unit.id] === undefined;
    const safe = alone || removed ? fallbackTerritory(scenario, ground, unit.factionId) : unit.territoryId;
    if (roll > deathRoll && safe !== undefined) {
      if (safe !== unit.territoryId || removed) restored.push({ ...unit, territoryId: safe });
      return;
    }
    if (!removed) died.push(unit.id);
    events.push({
      factionId: unit.factionId,
      generalId,
      kind: "general-died",
      territoryId: unit.territoryId,
      unitId: unit.id
    });
    const called = callReplacement(scenario, generals, unit.factionId, unavailable, start.turnNumber);
    generals = called.generals;
    if (called.outcome !== undefined) events.push(called.outcome);
  });
  return {
    ...draft,
    armies: replaceArmies(removeArmies(draft.armies, died), restored),
    events: [...draft.events, ...events],
    areaState: { ...draft.areaState, generals }
  };
};

/**
 * The generals who roll, in id order: those still standing and those the ground steps removed
 * (his side destroyed, or surrendered with nowhere to go), when broken or left alone.
 */
function generalsAtRisk(draft: TurnDraft): readonly AtRisk[] {
  const { scenario, start } = draft.input;
  const broken = brokenUnits(scenario, draft);
  const taken = takenGenerals(draft);
  const standing = Object.values(draft.armies).filter(
    (other) => unitKind(scenario, start.raised, other.id) === "general"
  );
  return [...standing, ...taken]
    .sort((a, b) => compareIds(a.id, b.id))
    .flatMap((unit): AtRisk[] => {
      const generalId = findUnitDefinition(scenario, start.raised, unit.id)?.generalId;
      if (generalId === undefined) return [];
      const alone = isAlone(draft, unit);
      return broken.has(unit.id) || taken.includes(unit) || alone ? [{ alone, generalId, unit }] : [];
    });
}

/** Generals on the board at the start whom the ground steps removed; one sacked or disbanded for an impossible move left no army behind to break. */
function takenGenerals(draft: TurnDraft): readonly UnitState[] {
  const { scenario, start } = draft.input;
  const gone = new Set([
    ...draft.events.flatMap((event) => (event.kind === "general-sacked" ? [event.order.unitId] : [])),
    ...draft.orders.invalid.map((outcome) => outcome.order.unitId)
  ]);
  return Object.values(start.units).filter(
    (unit) =>
      draft.armies[unit.id] === undefined &&
      !gone.has(unit.id) &&
      unitKind(scenario, start.raised, unit.id) === "general"
  );
}

/** No ground unit of his own stands with him, and the enemy holds his territory whole or has an army there. */
function isAlone(draft: TurnDraft, unit: UnitState): boolean {
  const { scenario, start } = draft.input;
  const armies = Object.values(draft.armies);
  const here = armies.filter((other) => other.territoryId === unit.territoryId && other.id !== unit.id);
  const ownGround = here.some(
    (other) => other.factionId === unit.factionId && unitKind(scenario, start.raised, other.id) === "ground"
  );
  if (ownGround) return false;
  const ground = { control: draft.control.control, subTerritories: draft.areaState.subTerritories };
  return (
    heldWholeByAnother(scenario, ground, unit.territoryId, unit.factionId) ||
    here.some((other) => other.factionId !== unit.factionId && onGroundBoard(scenario, start.raised, other.id))
  );
}

/**
 * Units on a side whose army a d20 battle destroyed or routed, read from what the
 * battles did, never a grade's id:
 * - the grade destroyed the side (`lossPercent` 100) or demoralized all of it (routed);
 * - or every fighting unit on the side was destroyed by this turn's battles taken together:
 *   break-up below `breakUpShare`, or losses that add up over several attacks.
 */
function brokenUnits(scenario: Scenario, draft: TurnDraft): ReadonlySet<UnitId> {
  const { raised } = draft.input.start;
  const grades = new Map(scenario.d20.grades.map((grade) => [grade.id, grade]));
  const fought = [...draft.front.battles, ...draft.standing];
  const reports = [...draft.meetings.battles, ...fought.map((pending) => pending.report)];
  const destroyed = new Set(
    reports.flatMap((report) => report.losses.flatMap((loss) => (loss.destroyed ? [loss.unitId] : [])))
  );
  const broken = new Set<UnitId>();
  const mark = (
    side: BattleSide,
    effect: { readonly demoralized: string; readonly lossPercent: number } | undefined
  ): void => {
    const fighting = side.armies.filter((army) => unitKind(scenario, raised, army.unitId) !== "general");
    const wiped = fighting.length > 0 && fighting.every((army) => destroyed.has(army.unitId));
    if (wiped || (effect !== undefined && (effect.lossPercent >= 100 || effect.demoralized === "all")))
      for (const army of side.armies) broken.add(army.unitId);
  };
  for (const outcome of draft.meetings.battles) {
    const grade = grades.get(outcome.grade);
    mark(outcome.attacker, grade?.attacker);
    mark(outcome.defender, grade?.defender);
  }
  for (const { battle } of fought) {
    mark(battle.attacker, battle.grade.attacker);
    mark(battle.defender, battle.grade.defender);
  }
  return broken;
}

/**
 * Where a replacement general appears, and where a surviving general goes when he must
 * leave: the nearest territory the faction holds whole (by connections from its seat, the seat
 * first; ties in scenario order). Never contested ground, so a general arriving cannot keep a
 * contest alive. With no such territory he has no seat (undefined).
 */
export function fallbackTerritory(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  factionId: FactionId
): TerritoryId | undefined {
  const seat = requireFaction(scenario, factionId).seatTerritoryId;
  const distance =
    seat === undefined
      ? new Map<TerritoryId, number>()
      : territoriesWithin(scenario, seat, scenario.territories.length);
  const far = scenario.territories.length + 1;
  return scenario.territories
    .map((territory, order) => ({ distance: distance.get(territory.id) ?? far, id: territory.id, order }))
    .filter((entry) => holdsWhole(scenario, state, entry.id, factionId))
    .sort((a, b) => a.distance - b.distance || a.order - b.order)[0]?.id;
}
