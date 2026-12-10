import { groundOf, operationOn } from "../../engine/actions";
import {
  isUnitOrder,
  type FactionId,
  type GameState,
  type MoveOrder,
  type Order,
  type Scenario,
  type UnitOrder,
  type UnitState
} from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/card";
import type { PlanEntryShape, PlanKeyShape } from "../orders/feedback";
import { missionName, missionPlace, type Odds, oddsOf, routeHow } from "../orders/forecast";
import { validateRoute } from "../../engine/movement/routes";
import { territoryName } from "../words/names";

/**
 * A place's units grouped by the order each has. "No order
 * yet" first (the units the order rows apply to, once ticked); then a group for each order given
 * here, in the order of the units that have them: "Attack Aragón" with its odds, "Fall back to Navarra", "Replenish",
 * "Patrol Madrid", "Sack". Dig in is no order (it is what units with none do), so it has no group.
 */
export interface UnitGroup {
  /** How a move goes ("by rail"), when another group goes to the same place by another route. */
  readonly how?: string;
  /** The OrderIcon kind its heading shows. */
  readonly icon: string;
  /** "none", or the order's own id (`move:aragon`, `air:patrol:madrid`). */
  readonly id: string;
  /** Every plan key Remove takes out: one per unit. */
  readonly keys: readonly PlanKeyShape[];
  readonly odds?: Odds;
  /** One of the group's orders: a unit dropped on the group is given the same. Absent for No order yet. */
  readonly sample?: UnitOrder;
  readonly title: string;
  readonly units: readonly UnitState[];
}

/** The group id of a unit's order, and its icon and words. */
function described(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  order: UnitOrder
): { readonly icon: string; readonly id: string; readonly title: string } {
  switch (order.kind) {
    case "move": {
      const place = territoryName(scenario, order.to);
      // A move into a place someone else holds, or holds a share of, is an attack; into a place no one holds, a move.
      const attack = view.control[order.to] !== undefined && groundOf(view, factionId, order.to) !== "friendly";
      // A group a route: units sent the same place by different routes are told apart.
      const route = (order.legs ?? []).map((leg) => `${leg.kind}>${leg.to}`).join(",");
      return {
        icon: attack ? "attack" : "move",
        id: `move:${order.to}:${route}`,
        title: t(attack ? "card.groupAttack" : "card.groupMove", { place })
      };
    }
    case "withdraw":
      return {
        icon: "withdraw",
        id: `withdraw:${order.to}`,
        title: t("card.groupWithdraw", { place: territoryName(scenario, order.to) })
      };
    case "air-mission": {
      const { mission } = order;
      const where = mission.kind === "raid" ? mission.subTerritoryId : mission.territoryId;
      return {
        icon: mission.kind,
        id: `air:${mission.kind}:${where}`,
        title: t("card.groupMission", { mission: missionName(mission.kind), place: missionPlace(scenario, mission) })
      };
    }
    case "replenish":
      return { icon: "replenish", id: "replenish", title: t("card.groupReplenish") };
    case "disband":
      return { icon: "disband", id: "disband", title: t("card.groupDisband") };
    case "sack":
      return { icon: "sack", id: "sack", title: t("card.groupSack") };
  }
}

/** How a move goes, by its route's mode ("by rail"); undefined for one step. */
function howOf(scenario: Scenario, view: GameState, order: MoveOrder): string | undefined {
  const check = validateRoute(scenario, view, order);
  return check.ok
    ? (routeHow(scenario, { modeId: check.route.mode, route: check.route }) ?? t("card.routeStep"))
    : undefined;
}

/** The units of the side in a place, grouped by their order in the plan: No order yet first, always there. */
export function unitGroups(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  units: readonly UnitState[],
  entries: readonly PlanEntryShape[]
): readonly UnitGroup[] {
  const planned: readonly Order[] = entries.map((entry) => entry.order);
  const byUnit = new Map(
    entries.flatMap(({ key, order }) => (isUnitOrder(order) ? [[order.unitId, { key, order }] as const] : []))
  );
  const none: UnitState[] = [];
  const groups = new Map<
    string,
    { icon: string; keys: PlanKeyShape[]; sample: UnitOrder; title: string; units: UnitState[] }
  >();
  for (const unit of units) {
    const given = byUnit.get(unit.id);
    if (given === undefined) {
      none.push(unit);
      continue;
    }
    const { icon, id, title } = described(scenario, view, factionId, given.order);
    const group = groups.get(id) ?? { icon, keys: [], sample: given.order, title, units: [] };
    group.keys.push(given.key);
    group.units.push(unit);
    groups.set(id, group);
  }
  const moves = [...groups.values()].flatMap((group) => (group.sample.kind === "move" ? [group.sample.to] : []));
  return [
    { icon: "units", id: "none", keys: [], title: t("card.groupNone"), units: none },
    ...[...groups].map(([id, group]): UnitGroup => {
      const { sample } = group;
      const odds =
        sample.kind === "move" && group.icon === "attack"
          ? oddsOf(operationOn(scenario, view, factionId, sample.to, planned)?.estimate)
          : undefined;
      const how =
        sample.kind === "move" && moves.filter((to) => to === sample.to).length > 1
          ? howOf(scenario, view, sample)
          : undefined;
      return { ...group, ...(how === undefined ? {} : { how }), id, ...(odds === undefined ? {} : { odds }) };
    })
  ];
}
