import type { MoveOrder, TerritoryId, UnitId, UnitState } from "../engine/types";
import type { Assessment } from "./assessment";

/**
 * A computer player's orders as they take shape, and what they leave behind: the own
 * defence standing in each territory once the planned armies have left or arrived.
 */
export interface Plan {
  /** Plans an army's move. `arrives` is true for a reinforcement, which joins the destination's defence. */
  readonly commit: (unit: UnitState, to: TerritoryId, arrives: boolean) => void;
  /** How many own armies the plan leaves standing in a territory. */
  readonly armiesIn: (territoryId: TerritoryId) => number;
  /**
   * What sending these armies away costs: for each origin, its stake times the rise in its
   * danger. Undefined when they would leave an objective, or a victory-critical territory,
   * with none of the own armies standing there now. Planned arrivals do not count for
   * this: a move in can still fail (a bounce, a battle on the way, a full railhead), so the last
   * army on the ground never leaves it. A critical territory may be left empty only to attack
   * `target` when every hostile army that threatens it stands there (the attack meets that threat),
   * or when a rival that would win by taking it holds ground there: staying put cannot stop a
   * leader who needs any one of several territories, and a foothold takes one off its count. One
   * foothold makes up for one territory lost, so a plan opens one critical territory so, no more.
   * When a rival needs two territories, the second of a deciding pair to be left empty is critical too.
   */
  readonly exposure: (departures: readonly UnitState[], target?: TerritoryId) => number | undefined;
  /** What one more army in a territory is worth: its stake times the fall in its danger. */
  readonly reinforcementGain: (unit: UnitState, territoryId: TerritoryId) => number;
  /** Whether the army still has no order. */
  readonly isFree: (unit: UnitState) => boolean;
  readonly orders: () => readonly MoveOrder[];
  /** Whether a planned attack leaves a critical territory open to strike its leader (`exposure`). */
  readonly opensCritical: () => boolean;
}

/**
 * `holds` says which own units hold ground (units that can fight). Only they count as the
 * army left standing on an objective: trucks follow the armies that leave (`withRoutes`) and
 * generals are planned on their own, so neither keeps an objective held.
 */
export function createPlan(
  assessment: Assessment,
  own: readonly UnitState[],
  holds: (unit: UnitState) => boolean = () => true
): Plan {
  const defence = new Map<TerritoryId, number>();
  const count = new Map<TerritoryId, number>();
  // Own armies standing in each territory now and still without an order.
  const staying = new Map<TerritoryId, number>();
  const ordered = new Set<UnitId>();
  const orders: MoveOrder[] = [];
  let opened = false;
  for (const unit of own) {
    add(defence, unit.territoryId, assessment.defenceOf(unit));
    add(count, unit.territoryId, 1);
    if (holds(unit)) add(staying, unit.territoryId, 1);
  }

  const exposure = (departures: readonly UnitState[], target?: TerritoryId): number | undefined => {
    const leaving = new Map<TerritoryId, { readonly armies: number; readonly value: number }>();
    for (const unit of departures) {
      const before = leaving.get(unit.territoryId) ?? { armies: 0, value: 0 };
      leaving.set(unit.territoryId, {
        armies: before.armies + (holds(unit) ? 1 : 0),
        value: before.value + assessment.defenceOf(unit)
      });
    }
    let cost = 0;
    let opening = opened;
    for (const [origin, { armies, value }] of leaving) {
      const remaining = (staying.get(origin) ?? 0) - armies;
      if (remaining <= 0 && assessment.isObjective(origin)) return undefined;
      // Critical ground is emptied only by an attack that meets its threat or strikes its leader.
      if (remaining <= 0 && decides(origin, leaving) && !onlyThreatFrom(origin, target)) {
        if (opening || target === undefined || !assessment.strikesThreat(origin, target)) return undefined;
        opening = true;
      }
      const standing = defence.get(origin) ?? 0;
      cost +=
        assessment.stake(origin) * (assessment.danger(origin, standing - value) - assessment.danger(origin, standing));
    }
    return cost;
  };

  /** Whether leaving the territory empty could lose the game: on its own, or with another left empty by these departures or before them. */
  const decides = (origin: TerritoryId, leaving: ReadonlyMap<TerritoryId, { readonly armies: number }>): boolean =>
    assessment.isCritical(origin) ||
    assessment.criticalWith(origin).some((other) => (staying.get(other) ?? 0) - (leaving.get(other)?.armies ?? 0) <= 0);

  const onlyThreatFrom = (origin: TerritoryId, target: TerritoryId | undefined): boolean =>
    target !== undefined && [...assessment.threatOrigins(origin)].every((territoryId) => territoryId === target);

  const reinforcementGain = (unit: UnitState, territoryId: TerritoryId): number => {
    const standing = defence.get(territoryId) ?? 0;
    const after = standing + assessment.defenceOf(unit);
    return (
      assessment.stake(territoryId) * (assessment.danger(territoryId, standing) - assessment.danger(territoryId, after))
    );
  };

  const commit = (unit: UnitState, to: TerritoryId, arrives: boolean): void => {
    ordered.add(unit.id);
    orders.push({ factionId: unit.factionId, from: unit.territoryId, kind: "move", to, unitId: unit.id });
    add(defence, unit.territoryId, -assessment.defenceOf(unit));
    add(count, unit.territoryId, -1);
    if (holds(unit)) add(staying, unit.territoryId, -1);
    opened ||=
      (staying.get(unit.territoryId) ?? 0) <= 0 &&
      decides(unit.territoryId, new Map()) &&
      !onlyThreatFrom(unit.territoryId, to);
    if (arrives) {
      add(defence, to, assessment.defenceOf(unit));
      add(count, to, 1);
    }
  };

  return {
    armiesIn: (territoryId) => count.get(territoryId) ?? 0,
    commit,
    exposure,
    isFree: (unit) => !ordered.has(unit.id),
    opensCritical: () => opened,
    orders: () => orders,
    reinforcementGain
  };
}

function add(map: Map<TerritoryId, number>, key: TerritoryId, amount: number): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}
