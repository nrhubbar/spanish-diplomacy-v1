import { onGroundBoard } from "../../engine/units/lookup";
import { groundView } from "../../engine/air/pieces";
import { compareIds } from "../../engine/board";
import { armyValue, oddsForValues } from "../../engine/combat";
import { groundSides, loneSide } from "../../engine/control";
import { requireAiProfile, requireFaction } from "../../engine/lookup";
import { isContested, isPartitioned } from "../../engine/partition/holders";
import { canWithdraw } from "../../engine/partition/orders";
import { withdrawRoutes } from "../../engine/partition/paths";
import type { FactionId, TerritoryId, UnitId, UnitState, WithdrawOrder } from "../../engine/types";
import { canFight } from "../../engine/units/fighting";
import { standingRoleAt } from "../../engine/d20/roles";
import { assess, type Assessment } from "../assessment";
import type { OrderPlanner, PlanningContext } from "./planner";

/**
 * The computer player's Withdraw orders, in contested ground only. By default its units
 * there attack (the standing battle) or sweep. It withdraws:
 * - every unit, when the position is hopeless: the faction defends there and its stored attacker
 *   (the strongest, with several) would attack in the standing battle, and the engine's
 *   own odds for that battle, without works as the standing battle fights it, give it at least the profile's
 *   `withdraw.hopelessTakeChance` of taking the territory whole; or every unit there is
 *   demoralized;
 * - its demoralized units, when healthy ones stay to hold, since a demoralized unit cannot
 *   recover in contested ground but can rest behind the line.
 * Its seat, its last objective (the only one it has units in) and victory-critical ground
 * (`Assessment.isCritical`) are a last stand. Every unit leaves them only when the standing battle
 * would take them whole at the stricter `withdraw.lastStandTakeChance`, demoralized or not, so the
 * computer player never walks off them while the odds of holding are better than hopeless.
 * Under the partition rules a territory where only one side has ground armies flips to it whole, so a hopeless
 * last stand keeps a rearguard: its strongest defender stays and holds it, and only the others
 * leave. A lone defender stays (S3).
 * Each goes to the reachable neighbour holding the most of its units, ties by scenario order.
 */
export const planWithdrawals: OrderPlanner<WithdrawOrder> = (context) => {
  const { factionId, planned, scenario, state } = context;
  if (!isPartitioned(scenario)) return [];
  const ordered = new Set(planned.flatMap((order) => ("unitId" in order ? [order.unitId] : [])));
  const units = Object.values(state.units);
  const stands = lastStandsOf(context);
  return scenario.territories.flatMap((territory): WithdrawOrder[] => {
    if (!isContested(scenario, state, territory.id)) return [];
    const own = units.filter(
      (unit) =>
        unit.territoryId === territory.id &&
        unit.factionId === factionId &&
        !ordered.has(unit.id) &&
        canWithdraw(scenario, state, unit.id)
    );
    // Aircraft hold and contest no ground, so they are no enemy to withdraw from.
    const enemies = units.filter(
      (unit) =>
        unit.territoryId === territory.id &&
        unit.factionId !== factionId &&
        onGroundBoard(scenario, state.raised, unit.id)
    );
    if (own.length === 0 || enemies.length === 0) return [];
    const to = bestRoute(context, territory.id, []);
    if (to === undefined) return [];
    const lastStand = stands.isLastStand(territory.id);
    const giving = hopeless(context, territory.id, own, enemies, lastStand) ? own : leavingDemoralized(own);
    // A last stand is never walked off whole, since the enemy left alone there takes it whole.
    const leaving = lastStand && handsOver(context, territory.id, giving) ? withRearguard(context, giving) : giving;
    // Each army leaves out of its own pocket; one whose pocket has no way out stays.
    const orders = leaving.flatMap((unit) => {
      const way = bestRoute(context, territory.id, [unit.id]);
      return way === undefined ? [] : [order(factionId, unit.id, territory.id, way)];
    });
    stands.leave(
      territory.id,
      leaving.filter((unit) => orders.some((entry) => entry.unitId === unit.id))
    );
    return orders;
  });
};

function order(factionId: FactionId, unitId: UnitId, from: TerritoryId, to: TerritoryId): WithdrawOrder {
  return { factionId, from, kind: "withdraw", to, unitId };
}

/**
 * Whether holding the contested territory is hopeless. Values are summed as a battle side sums
 * them; a demoralized unit cannot attack. The standing battle's roles are fixed:
 * only a faction that defends there is attacked, and only by the stored attackers;
 * the strongest of them, each fighting its own battle, is the threat.
 */
function hopeless(
  { factionId, scenario, state }: PlanningContext,
  territoryId: TerritoryId,
  own: readonly UnitState[],
  enemies: readonly UnitState[],
  lastStand: boolean
): boolean {
  if (!lastStand && own.every((unit) => unit.morale.demoralized)) return true;
  const role = standingRoleAt(scenario, state, territoryId);
  if (role?.defender !== factionId) return false;
  const { withdraw } = requireAiProfile(scenario, factionId);
  const attackOf = (units: readonly UnitState[]): number =>
    units
      .filter((unit) => !unit.morale.demoralized)
      .reduce((sum, unit) => sum + armyValue(scenario, state.raised, unit, "attack"), 0);
  const defence = own.reduce((sum, unit) => sum + armyValue(scenario, state.raised, unit, "defence"), 0);
  const threats = [role.attacker, ...(role.extraAttackers ?? [])]
    .map((attacker) => ({ attack: attackOf(enemies.filter((unit) => unit.factionId === attacker)), attacker }))
    .sort((left, right) => right.attack - left.attack || compareIds(left.attacker, right.attacker));
  const [threat] = threats;
  if (threat === undefined || threat.attack <= 0) return false;
  const odds = oddsForValues(
    scenario,
    state,
    { attackerFactionId: threat.attacker, defenderFactionIds: [factionId], diggingIn: false, territoryId },
    threat.attack,
    defence
  );
  return odds.takeChance >= (lastStand ? withdraw.lastStandTakeChance : withdraw.hopelessTakeChance);
}

interface LastStands {
  /** Whether the faction makes a last stand in the territory. */
  readonly isLastStand: (territoryId: TerritoryId) => boolean;
  /** Records the planned withdrawals, so an objective they empty no longer counts as held. */
  readonly leave: (territoryId: TerritoryId, leaving: readonly UnitState[]) => void;
}

/**
 * The territories the faction makes a last stand in: its seat, its last objective (when it
 * has units in only one), and victory-critical ground. Objectives emptied by withdrawals planned
 * earlier this turn no longer count, so two hopeless objectives are never both given up at once.
 */
function lastStandsOf({ factionId, scenario, state }: PlanningContext): LastStands {
  const faction = requireFaction(scenario, factionId);
  // Aircraft hold no ground, so only ground units keep an objective held.
  const ground = groundView(scenario, state);
  const standing = (territoryId: TerritoryId): readonly UnitState[] =>
    Object.values(ground.units).filter((unit) => unit.factionId === factionId && unit.territoryId === territoryId);
  const held = new Set(faction.objectiveTerritoryIds.filter((id) => standing(id).length > 0));
  let assessment: Assessment | undefined;
  return {
    isLastStand: (territoryId) => {
      if (territoryId === faction.seatTerritoryId || (held.size === 1 && held.has(territoryId))) return true;
      assessment ??= assess(scenario, ground, factionId);
      return assessment.isCritical(territoryId);
    },
    leave: (territoryId, leaving) => {
      const gone = new Set(leaving.map((unit) => unit.id));
      if (standing(territoryId).every((unit) => gone.has(unit.id))) held.delete(territoryId);
    }
  };
}

/**
 * Whether these withdrawals leave one other side alone on the ground there, which would take
 * the territory whole at the end of the turn. Only own units that can fight keep it held:
 * generals follow the armies, and trucks withdraw with them.
 */
function handsOver(
  { factionId, scenario, state }: PlanningContext,
  territoryId: TerritoryId,
  leaving: readonly UnitState[]
): boolean {
  const gone = new Set(leaving.map((unit) => unit.id));
  const staying = Object.values(state.units).filter(
    (unit) =>
      unit.territoryId === territoryId &&
      !gone.has(unit.id) &&
      (unit.factionId !== factionId || canFight(scenario, state.raised, unit.id))
  );
  const alone = loneSide(
    groundSides(scenario, state.raised, Object.fromEntries(staying.map((unit) => [unit.id, unit])), state),
    territoryId
  );
  return alone !== undefined && alone !== factionId;
}

/**
 * The units to withdraw from a last stand, less its rearguard: the best defender that can
 * fight, the healthy first, ties by id. With none that can fight, all leave: units that can't
 * fight don't keep ground held, so staying would save nothing.
 */
function withRearguard({ scenario, state }: PlanningContext, leaving: readonly UnitState[]): readonly UnitState[] {
  const [rearguard] = leaving
    .filter((unit) => canFight(scenario, state.raised, unit.id))
    .sort(
      (left, right) =>
        Number(left.morale.demoralized) - Number(right.morale.demoralized) ||
        armyValue(scenario, state.raised, right, "defence") - armyValue(scenario, state.raised, left, "defence") ||
        compareIds(left.id, right.id)
    );
  return leaving.filter((unit) => unit !== rearguard);
}

function leavingDemoralized(own: readonly UnitState[]): readonly UnitState[] {
  const shaken = own.filter((unit) => unit.morale.demoralized);
  return shaken.length < own.length ? shaken : [];
}

function bestRoute(
  { factionId, scenario, state }: PlanningContext,
  from: TerritoryId,
  unitIds: readonly UnitId[]
): TerritoryId | undefined {
  const friends = (id: TerritoryId): number =>
    Object.values(state.units).filter(
      (unit) =>
        unit.territoryId === id && unit.factionId === factionId && onGroundBoard(scenario, state.raised, unit.id)
    ).length;
  const rank = (id: TerritoryId): number => scenario.territories.findIndex((territory) => territory.id === id);
  return withdrawRoutes(scenario, state, factionId, from, unitIds)
    .map((route) => route.to)
    .sort((left, right) => friends(right) - friends(left) || rank(left) - rank(right) || compareIds(left, right))[0];
}
