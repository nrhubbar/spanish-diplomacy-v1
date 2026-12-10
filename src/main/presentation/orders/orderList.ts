import { unitKind } from "../../engine/units/lookup";
import { groundOf, operationOn } from "../../engine/actions";
import { recruitPrice } from "../../engine/manifest/effects";
import { entryOf, itemOf } from "../../engine/manifest/items";
import { itemName } from "../manifest/items";
import { balanceAfter } from "../../engine/actions/plan";
import { flightProblem } from "../../engine/air/validation";
import { upkeepShortfall } from "../../engine/economy/upkeep";
import { requireUnitType } from "../../engine/lookup";
import { validateRoute } from "../../engine/movement/routes";
import { recruitSiteProblem, recruitSlots } from "../../engine/recruitment/sites";
import { canAfford } from "../../engine/resources";
import type {
  FactionId,
  GameState,
  Order,
  Resources,
  Scenario,
  TerritoryId,
  UnitId,
  UnitState
} from "../../engine/types";
import { formatList, type MessageKey, t } from "../../i18n";
import "../../i18n/en/orders";
import { amountText, projectBaseName } from "../economy/amounts";
import { districtName, missionName, missionPlace, type Odds, oddsOf, routeHow } from "./forecast";
import { glyphs } from "../words/glyphs";
import { contestedHere } from "../card/placeFacts";
import { territoryName, unitName } from "../words/names";

/**
 * The Orders list. Still to do at the top (forces with no order that
 * were not told to dig in, unspent money, aircraft on the ground, a shortfall next turn), then
 * the orders by kind, a group move as one row, then what everyone else will do.
 */

export type OrderGroupKind =
  "moves" | "withdrawals" | "replenish" | "disband" | "air" | "recruits" | "builds" | "manifest";

/** One row of the list: what it says, and every plan key its Remove takes out. */
export interface OrderRow<K extends string> {
  readonly detail: string;
  readonly id: string;
  readonly keys: readonly K[];
  readonly odds?: Odds;
  /** The places the row is about: a place card lists the rows that touch it. */
  readonly places: readonly TerritoryId[];
  readonly title: string;
}

export interface OrderGroup<K extends string> {
  readonly kind: OrderGroupKind;
  readonly label: string;
  readonly rows: readonly OrderRow<K>[];
}

const groupKeys = {
  air: "orders.groupAir",
  builds: "orders.groupBuilds",
  disband: "orders.groupDisband",
  manifest: "orders.groupManifest",
  moves: "orders.groupMoves",
  recruits: "orders.groupRecruits",
  replenish: "orders.groupReplenish",
  withdrawals: "orders.groupWithdrawals"
} as const satisfies Readonly<Record<OrderGroupKind, MessageKey>>;

const groupOrder: readonly OrderGroupKind[] = [
  "moves",
  "withdrawals",
  "air",
  "replenish",
  "disband",
  "recruits",
  "builds",
  "manifest"
];

interface Keyed<K extends string> {
  readonly key: K;
  readonly order: Order;
}

/** Rows built from entries sharing an id, in the order each id first appears. */
function rowsBy<K extends string>(
  entries: readonly Keyed<K>[],
  idOf: (order: Order) => string | undefined,
  row: (orders: readonly Order[], keys: readonly K[]) => Omit<OrderRow<K>, "id" | "keys">
): readonly OrderRow<K>[] {
  const groups = new Map<string, { readonly keys: K[]; readonly orders: Order[] }>();
  for (const { key, order } of entries) {
    const id = idOf(order);
    if (id === undefined) continue;
    const group = groups.get(id) ?? { keys: [], orders: [] };
    group.keys.push(key);
    group.orders.push(order);
    groups.set(id, group);
  }
  return [...groups].map(([id, { keys, orders }]) => ({ ...row(orders, keys), id, keys }));
}

/** Every order of the plan in rows, grouped by kind; a group move is one row. */
export function orderGroups<K extends string>(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  entries: readonly Keyed<K>[]
): readonly OrderGroup<K>[] {
  const planned = entries.map((entry) => entry.order);
  const at = (unitId: UnitId): TerritoryId => view.units[unitId]?.territoryId ?? ("" as TerritoryId);
  const rows: Readonly<Record<OrderGroupKind, readonly OrderRow<K>[]>> = {
    air: rowsBy(
      entries,
      (order) => (order.kind === "air-mission" || order.kind === "sack" ? `air:${order.unitId}` : undefined),
      ([order]) => {
        if (order?.kind === "air-mission") {
          const where =
            order.mission.kind === "raid"
              ? scenario.index.subTerritories.get(order.mission.subTerritoryId)?.territoryId
              : order.mission.territoryId;
          return {
            detail: t("orders.flies", {
              mission: missionName(order.mission.kind),
              place: missionPlace(scenario, order.mission)
            }),
            places: [at(order.unitId), ...(where === undefined ? [] : [where])],
            title: unitName(scenario, order.unitId)
          };
        }
        const unitId = order !== undefined && "unitId" in order ? order.unitId : ("" as UnitId);
        return { detail: t("orders.sacked"), places: [at(unitId)], title: unitName(scenario, unitId) };
      }
    ),
    builds: rowsBy(
      entries,
      (order) =>
        order.kind === "build" ? `build:${order.subTerritoryId}:${JSON.stringify(order.project)}` : undefined,
      (orders) => {
        const [order] = orders;
        if (order?.kind !== "build") return { detail: "", places: [], title: "" };
        const place = scenario.index.subTerritories.get(order.subTerritoryId)?.territoryId;
        return {
          detail: districtName(scenario, order.subTerritoryId),
          places: place === undefined ? [] : [place],
          title: count(orders.length, projectBaseName(scenario, order.project))
        };
      }
    ),
    disband: inPlace(scenario, entries, "disband", at),
    manifest: rowsBy(
      entries,
      (order) => (order.kind === "manifest" ? `manifest:${String(order.slot)}` : undefined),
      ([order]) => {
        if (order?.kind !== "manifest") return { detail: "", places: [], title: "" };
        return manifestRow(scenario, view, order);
      }
    ),
    moves: moveRows(scenario, view, factionId, entries, planned, "move"),
    recruits: rowsBy(
      entries,
      (order) => (order.kind === "recruit" ? `recruit:${order.territoryId}:${order.unitTypeId}` : undefined),
      (orders) => {
        const [order] = orders;
        if (order?.kind !== "recruit") return { detail: "", places: [], title: "" };
        return {
          detail: territoryName(scenario, order.territoryId),
          places: [order.territoryId],
          title: count(orders.length, requireUnitType(scenario, order.unitTypeId).name)
        };
      }
    ),
    replenish: inPlace(scenario, entries, "replenish", at),
    withdrawals: moveRows(scenario, view, factionId, entries, planned, "withdraw")
  };
  return groupOrder.flatMap((kind) =>
    rows[kind].length === 0 ? [] : [{ kind, label: t(groupKeys[kind]), rows: rows[kind] }]
  );
}

/** One Manifest order as a row: the item, then its price (or that it resumes), what it pauses and the turn it is ready. */
function manifestRow<K extends string>(
  scenario: Scenario,
  view: GameState,
  order: Extract<Order, { readonly kind: "manifest" }>
): Omit<OrderRow<K>, "id" | "keys"> {
  const item = itemOf(scenario, order.itemId);
  const progress = entryOf(view, order.factionId).progress[order.itemId];
  const held = entryOf(view, order.factionId).slots[order.slot];
  const paused =
    held === null || held === undefined || held === order.itemId ? undefined : itemOf(scenario, held)?.name;
  // A paused item was paid for when it started.
  const price = item === undefined || progress !== undefined ? {} : item.cost;
  const parts = [
    progress === undefined ? amountText(scenario, price, ", ") : t("orders.manifestResumes"),
    ...(paused === undefined ? [] : [t("orders.manifestPauses", { item: paused })]),
    t("orders.manifestReady", { turn: view.turnNumber - 1 + (item?.turns ?? 1) - (progress ?? 0) })
  ];
  return { detail: parts.join(` ${glyphs.dot} `), places: [], title: itemName(scenario, order.itemId) };
}

/** "2 × Infantry regiment", or the name alone for one. */
function count(howMany: number, name: string): string {
  return howMany > 1 ? `${String(howMany)} ${glyphs.times} ${name}` : name;
}

function inPlace<K extends string>(
  scenario: Scenario,
  entries: readonly Keyed<K>[],
  kind: "replenish" | "disband",
  at: (unitId: UnitId) => TerritoryId
): readonly OrderRow<K>[] {
  return rowsBy(
    entries,
    (order) => (order.kind === kind ? `${kind}:${at(order.unitId)}` : undefined),
    (orders) => {
      const [order] = orders;
      const place = order !== undefined && "unitId" in order ? at(order.unitId) : ("" as TerritoryId);
      return {
        detail: t(kind === "replenish" ? "orders.replenishing" : "orders.disbanding", { count: orders.length }),
        places: [place],
        title: territoryName(scenario, place)
      };
    }
  );
}

function moveRows<K extends string>(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  entries: readonly Keyed<K>[],
  planned: readonly Order[],
  kind: "move" | "withdraw"
): readonly OrderRow<K>[] {
  return rowsBy(
    entries,
    (order) => (order.kind === kind ? `${kind}:${order.from}:${order.to}` : undefined),
    (orders) => {
      const [order] = orders;
      if (order?.kind !== "move" && order?.kind !== "withdraw") return { detail: "", places: [], title: "" };
      const check = order.kind === "move" ? validateRoute(scenario, view, order) : undefined;
      const how = check?.ok === true ? routeHow(scenario, { modeId: check.route.mode, route: check.route }) : undefined;
      const units = t(kind === "move" ? "orders.units" : "orders.fallingBack", { count: orders.length });
      const odds =
        kind === "move" ? oddsOf(operationOn(scenario, view, factionId, order.to, planned)?.estimate) : undefined;
      return {
        detail: how === undefined ? units : `${units} ${glyphs.dot} ${how}`,
        ...(odds === undefined ? {} : { odds }),
        places: [order.from, order.to],
        title: t("orders.route", { from: territoryName(scenario, order.from), to: territoryName(scenario, order.to) })
      };
    }
  );
}

/** What a Still to do row opens: a place's card, or an aircraft's. */
export type TodoOpen =
  { readonly kind: "place"; readonly territoryId: TerritoryId } | { readonly kind: "unit"; readonly unitId: UnitId };

export interface TodoRow {
  readonly id: string;
  readonly open?: TodoOpen;
  readonly text: string;
}

/** The units whose order the plan holds: a move, a withdrawal, Replenish or Disband. */
function orderedUnits(planned: readonly Order[]): ReadonlySet<UnitId> {
  return new Set(
    planned.flatMap((order) =>
      order.kind === "move" || order.kind === "withdraw" || order.kind === "replenish" || order.kind === "disband"
        ? [order.unitId]
        : []
    )
  );
}

/** The faction's ground units (no aircraft, no generals) without an order, in the scenario's territory order. */
export function idleUnits(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[]
): readonly UnitState[] {
  const ordered = orderedUnits(planned);
  const place = (unit: UnitState): number =>
    scenario.territories.findIndex((territory) => territory.id === unit.territoryId);
  return Object.values(view.units)
    .filter(
      (unit) =>
        unit.factionId === factionId && !ordered.has(unit.id) && unitKind(scenario, view.raised, unit.id) === "ground"
    )
    .sort((a, b) => place(a) - place(b));
}

/** The territories units stand in, in the order first met. */
function placesOf(units: readonly UnitState[]): readonly TerritoryId[] {
  return [...new Set(units.map((unit) => unit.territoryId))];
}

/** What the treasury keeps once the plan is paid, when that could still buy a unit. */
function unspent(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[]
): Resources | undefined {
  const left = balanceAfter(scenario, view, factionId, planned);
  if (left === undefined || scenario.recruitment === undefined) return undefined;
  const buys = scenario.unitTypes.some(
    (type) =>
      type.recruit !== undefined &&
      (type.recruit.factionIds === undefined || type.recruit.factionIds.includes(factionId)) &&
      canAfford(left, recruitPrice(scenario, view, factionId, type.id))
  );
  return buys ? left : undefined;
}

/** The first place, in scenario order, where the faction can still order a recruit. */
function recruitSite(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[]
): TerritoryId | undefined {
  return scenario.territories.find(
    ({ id }) =>
      groundOf(view, factionId, id) === "friendly" &&
      recruitSiteProblem(scenario, view, factionId, id) === undefined &&
      planned.filter((order) => order.kind === "recruit" && order.territoryId === id).length <
        recruitSlots(scenario, view, id)
  )?.id;
}

/** What is still to do, each row opening the place or aircraft it is about. */
export function stillToDo(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[],
  dugIn: ReadonlySet<UnitId>
): readonly TodoRow[] {
  const short = upkeepShortfall(scenario, view, factionId, planned);
  const shortage: readonly TodoRow[] = scenario.resources.some((resource) => (short[resource.id] ?? 0) > 0)
    ? [{ id: "shortage", text: t("orders.shortage", { amount: amountText(scenario, short, ", ") }) }]
    : [];
  // Orders that cost more than the treasury holds (a Manifest item is paid after Build and Recruit orders) say so before they are sent.
  const after = balanceAfter(scenario, view, factionId, planned);
  const over = Object.fromEntries(
    Object.entries(after ?? {})
      .filter(([, value]) => value < 0)
      .map(([id, value]) => [id, -value])
  );
  const overspent: readonly TodoRow[] =
    Object.keys(over).length === 0
      ? []
      : [{ id: "overspent", text: t("orders.overspent", { amount: amountText(scenario, over, ", ") }) }];
  const idle = idleUnits(scenario, view, factionId, planned).filter(
    (unit) => !dugIn.has(unit.id) && !contestedHere(scenario, view, unit.territoryId)
  );
  const forces = placesOf(idle).map((territoryId): TodoRow => ({
    id: `idle:${territoryId}`,
    open: { kind: "place", territoryId },
    text: t("orders.idle", {
      count: idle.filter((unit) => unit.territoryId === territoryId).length,
      place: territoryName(scenario, territoryId)
    })
  }));
  const flying = new Set(planned.flatMap((order) => (order.kind === "air-mission" ? [order.unitId] : [])));
  const aircraft = Object.values(view.units)
    .filter(
      (unit) =>
        unit.factionId === factionId &&
        unitKind(scenario, view.raised, unit.id) === "air" &&
        !flying.has(unit.id) &&
        flightProblem(scenario, view, unit) === undefined
    )
    .map((unit): TodoRow => ({
      id: `air:${unit.id}`,
      open: { kind: "unit", unitId: unit.id },
      text: t("orders.grounded", {
        place: territoryName(scenario, unit.territoryId),
        unit: unitName(scenario, unit.id)
      })
    }));
  const left = unspent(scenario, view, factionId, planned);
  const site = left === undefined ? undefined : recruitSite(scenario, view, factionId, planned);
  const positive = left === undefined ? {} : Object.fromEntries(Object.entries(left).filter(([, value]) => value > 0));
  const money: readonly TodoRow[] =
    left === undefined
      ? []
      : [
          {
            id: "money",
            ...(site === undefined ? {} : { open: { kind: "place", territoryId: site } as const }),
            text: t("orders.unspent", { amount: amountText(scenario, positive, ", ") })
          }
        ];
  return [...overspent, ...shortage, ...forces, ...money, ...aircraft];
}

/** What every unit without an order will do, one line for each standing order. */
export function everyoneElse(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[]
): readonly string[] {
  const idle = idleUnits(scenario, view, factionId, planned);
  const contested = (unit: UnitState): boolean => contestedHere(scenario, view, unit.territoryId);
  const buckets: readonly (readonly [MessageKey, readonly UnitState[]])[] = [
    ["orders.othersDigIn", idle.filter((unit) => !contested(unit) && !unit.morale.demoralized)],
    ["orders.othersRest", idle.filter((unit) => !contested(unit) && unit.morale.demoralized)],
    ["orders.othersAttack", idle.filter((unit) => contested(unit) && !unit.morale.demoralized)],
    ["orders.othersHold", idle.filter((unit) => contested(unit) && unit.morale.demoralized)]
  ];
  return buckets.flatMap(([key, units]) =>
    units.length === 0
      ? []
      : [t(key, { count: units.length, places: formatList(placesOf(units).map((id) => territoryName(scenario, id))) })]
  );
}
