import { findTypeOfUnit, unitKind } from "../../engine/units/lookup";
import type { AttackEstimate } from "../../engine/combat/estimate";
import { type DieEffect, dieEffects } from "../battle/dieEffects";
import {
  groundOf,
  moveOrdersAlong,
  operationOn,
  type RouteChoice,
  type TargetOffer,
  type TargetRef
} from "../../engine/actions";
import { sumResources } from "../../engine/economy/resources";
import type {
  AirMission,
  AirMissionKind,
  AirMissionOrder,
  FactionId,
  GameState,
  MoveOrder,
  Order,
  RaidOutcome,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitId
} from "../../engine/types";
import { formatNumber, type MessageKey, t } from "../../i18n";
import "../../i18n/en/air";
import "../../i18n/en/card";
import { amountText } from "../economy/amounts";
import { moveModeName } from "../rules/features";
import { glyphs } from "../words/glyphs";
import { type OddsTone, chanceTone } from "../battle/odds";
import { refusalText } from "../words/refusals";
import { raidResultNames } from "../report/system/air";
import { factionName, territoryName, unitName } from "../words/names";
import { requireSubTerritory } from "../../engine/lookup";

/**
 * The target lists and the forecast. A row says where, what happens there, how
 * (the scenario's word for the mode, nothing for a plain step) and the odds; the forecast says
 * the same once, with the units it counts, what it costs and what is left behind. The numbers
 * are the engine's (`operationOn`); only the words are here.
 */

/** The odds as now, "≈ 1:1 · 15%", with how they read at a glance. */
export interface Odds {
  readonly text: string;
  readonly tone: OddsTone | "safe";
}

/** The odds of a move's estimate: a battle's, or "Unopposed"; a reinforcement has none. */
export function oddsOf(estimate: AttackEstimate | undefined): Odds | undefined {
  switch (estimate?.kind) {
    case "battle":
      return {
        text: `${glyphs.approx} ${estimate.oddsLabel} ${glyphs.dot} ${formatNumber(estimate.takeChance, { style: "percent" })}`,
        tone: chanceTone(estimate.takeChance)
      };
    case "unopposed":
      return { text: t("card.unopposed"), tone: "safe" };
    default:
      return undefined;
  }
}

/** "by rail", in the scenario's words; nothing for a plain step. */
export function routeHow(scenario: Scenario, choice: RouteChoice | undefined): string | undefined {
  if (choice === undefined || choice.route.shape === "step") return undefined;
  return t("card.by", { mode: moveModeName(scenario, choice.modeId).toLocaleLowerCase() });
}

/** What a request for targets is: units moving from a place, or an aircraft's mission. */
export type TargetRequest =
  | { readonly kind: "move" | "withdraw"; readonly from: TerritoryId; readonly unitIds: readonly UnitId[] }
  | { readonly kind: "fly"; readonly mission: AirMissionKind; readonly unitId: UnitId };

/** One row of a target list, numbered as its pin on the map. */
export interface TargetRow {
  readonly how?: string;
  readonly name: string;
  readonly number: number;
  readonly odds?: Odds;
  /** Why it can't be chosen; the row is greyed. */
  readonly reason?: string;
  /** What going there is: its row's icon. */
  readonly relation: TargetOffer["relation"];
  readonly target: TargetRef;
  readonly territoryId: TerritoryId;
  readonly what: string;
}

const relationKeys = {
  attack: "card.attack",
  "join-battle": "card.joinBattle",
  reinforce: "card.yoursShort",
  withdraw: "card.fallBack",
  mission: "card.yoursShort",
  rebase: "card.yoursShort"
} as const satisfies Readonly<Record<TargetOffer["relation"], MessageKey>>;

/** Whose a mission's target is, from the viewer's side. */
function holderWord(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): string {
  const ground = groundOf(view, factionId, territoryId);
  const control = view.control[territoryId];
  if (ground === "friendly") return t("card.yoursShort");
  if (ground === "contested") return t("card.contestedShort");
  return control?.kind === "controlled"
    ? t("card.heldBy", { side: factionName(scenario, control.factionId) })
    : t("card.heldByNone");
}

/** The territory a target is in. */
function territoryOf(scenario: Scenario, target: TargetRef): TerritoryId {
  return target.kind === "territory"
    ? target.territoryId
    : requireSubTerritory(scenario, target.subTerritoryId).territoryId;
}

/** The Move orders a request's units would be given to a target by its best route. */
function movesTo(factionId: FactionId, request: TargetRequest, offer: TargetOffer, to: TerritoryId): readonly Order[] {
  if (request.kind === "fly") return [];
  const [best] = offer.routes;
  if (best !== undefined) return moveOrdersAlong(factionId, request.unitIds, best.route);
  return request.unitIds.map((unitId): MoveOrder => ({ factionId, from: request.from, kind: "move", to, unitId }));
}

/**
 * The target list: one row each, available first (the engine's order kept), then the refused
 * with their reason. A raid's list is its territories (`raidTerritoryRows`), then their districts.
 */
export function targetRows(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  request: TargetRequest,
  offers: readonly TargetOffer[],
  planned: readonly Order[]
): readonly TargetRow[] {
  const sorted = [
    ...offers.filter((offer) => offer.availability.ok),
    ...offers.filter((offer) => !offer.availability.ok)
  ];
  return sorted.map((offer, index): TargetRow => {
    const territoryId = territoryOf(scenario, offer.target);
    const name =
      offer.target.kind === "district"
        ? districtName(scenario, offer.target.subTerritoryId)
        : territoryName(scenario, territoryId);
    const how = routeHow(scenario, offer.routes[0]);
    const fights = offer.relation === "attack" || offer.relation === "join-battle";
    const support = request.kind === "fly" && request.mission === "support";
    const extra: readonly Order[] = support
      ? [{ factionId, kind: "air-mission", mission: { kind: "support", territoryId }, unitId: request.unitId }]
      : fights
        ? movesTo(factionId, request, offer, territoryId)
        : [];
    const odds =
      extra.length === 0
        ? undefined
        : oddsOf(operationOn(scenario, view, factionId, territoryId, planned, extra)?.estimate);
    return {
      ...(how === undefined ? {} : { how }),
      name,
      number: index + 1,
      ...(odds === undefined ? {} : { odds }),
      ...(offer.availability.ok ? {} : { reason: refusalText(scenario, offer.availability.refusal) }),
      relation: offer.relation,
      target: offer.target,
      territoryId,
      what:
        offer.relation === "mission"
          ? holderWord(scenario, view, factionId, territoryId)
          : t(relationKeys[offer.relation])
    };
  });
}

/** A district's name, with its territory's when they differ. */
export function districtName(scenario: Scenario, subTerritoryId: SubTerritoryId): string {
  const sub = scenario.index.subTerritories.get(subTerritoryId);
  if (sub === undefined) return subTerritoryId;
  const territory = territoryName(scenario, sub.territoryId);
  return sub.name === territory ? sub.name : t("card.districtIn", { district: sub.name, place: territory });
}

/** A raid's targets by territory, each row naming how many districts can be hit there. */
export function raidTerritoryRows(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  offers: readonly TargetOffer[]
): readonly TargetRow[] {
  const territories = [
    ...new Set(offers.filter((offer) => offer.availability.ok).map((offer) => territoryOf(scenario, offer.target)))
  ];
  const refused = offers.find((offer) => !offer.availability.ok);
  const rows = territories.map((territoryId, index): TargetRow => {
    const count = offers.filter((offer) => territoryOf(scenario, offer.target) === territoryId).length;
    return {
      name: territoryName(scenario, territoryId),
      number: index + 1,
      relation: "mission",
      target: { kind: "territory", territoryId },
      territoryId,
      what: `${holderWord(scenario, view, factionId, territoryId)} ${glyphs.dot} ${t("card.districts", { count })}`
    };
  });
  // Grounded or out of reach: every target is refused for the same reason, said once.
  return rows.length > 0 || refused === undefined || refused.availability.ok
    ? rows
    : [
        {
          name: territoryName(scenario, territoryOf(scenario, refused.target)),
          number: 1,
          reason: refusalText(scenario, refused.availability.refusal),
          relation: "mission",
          target: refused.target,
          territoryId: territoryOf(scenario, refused.target),
          what: ""
        }
      ];
}

/** The forecast card's words: its title, the odds when there is a battle, and its lines. */
export interface ForecastView {
  /** What changes the attack's die, when it would be a battle. */
  readonly die?: readonly DieEffect[];
  readonly lines: readonly string[];
  readonly odds?: Odds;
  readonly title: string;
}

/** The faction's ground units in a place that stay once the plan with `extra` is given. */
function staying(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  from: TerritoryId,
  orders: readonly Order[]
): number {
  const leaving = new Set(
    orders.flatMap((order) =>
      ((order.kind === "move" || order.kind === "withdraw") && order.from === from) || order.kind === "disband"
        ? [order.unitId]
        : []
    )
  );
  return Object.values(view.units).filter(
    (unit) =>
      unit.factionId === factionId &&
      unit.territoryId === from &&
      !leaving.has(unit.id) &&
      unitKind(scenario, view.raised, unit.id) === "ground"
  ).length;
}

/** What leaving these places costs: a place left with no garrison, trenches given up. */
export function leftBehind(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  origins: readonly TerritoryId[],
  planned: readonly Order[],
  extra: readonly Order[]
): readonly string[] {
  const given = new Set(extra.flatMap((order) => ("unitId" in order ? [order.unitId] : [])));
  const orders = [...planned.filter((order) => !("unitId" in order) || !given.has(order.unitId)), ...extra];
  return [...new Set(origins)].flatMap((from) => {
    if (staying(scenario, view, factionId, from, orders) > 0) return [];
    const place = territoryName(scenario, from);
    const works = view.fortification[from];
    return [
      t("card.noGarrison", { place }),
      ...(works?.factionId === factionId && works.level > 0 ? [t("card.losesTrenches", { place })] : [])
    ];
  });
}

/**
 * The forecast of a move into a place: Move, Invade and Reinforce. The
 * operation counts every unit already ordered there and says which.
 */
export function moveForecast(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  kind: "move" | "invade" | "reinforce",
  target: TerritoryId,
  planned: readonly Order[],
  extra: readonly MoveOrder[],
  route?: RouteChoice
): ForecastView {
  const place = territoryName(scenario, target);
  const operation = operationOn(scenario, view, factionId, target, planned, extra);
  const estimate = operation?.estimate;
  const odds = oddsOf(estimate);
  const title =
    kind === "invade"
      ? t("card.titleInvade", { place })
      : kind === "reinforce"
        ? t("card.titleReinforce", { place })
        : groundOf(view, factionId, target) === "contested"
          ? t("card.titleJoin", { place })
          : estimate?.kind === "reinforcement"
            ? t("card.titleReinforce", { place })
            : t("card.titleAttack", { place });
  const sent = new Set(extra.map((order) => order.unitId));
  const counted = operation?.unitIds ?? [];
  const groups = new Map<string, { readonly already: boolean; readonly from: TerritoryId; count: number }>();
  for (const unitId of counted) {
    const from = view.units[unitId]?.territoryId;
    if (from === undefined) continue;
    const already = !sent.has(unitId);
    const key = `${String(already)}:${from}`;
    const group = groups.get(key) ?? { already, count: 0, from };
    group.count += 1;
    groups.set(key, group);
  }
  const how = routeHow(scenario, route);
  const lines = [
    ...[...groups.values()]
      .sort((a, b) => Number(a.already) - Number(b.already))
      .map(({ already, count, from }) =>
        already
          ? t("card.countedAlready", { count, place: territoryName(scenario, from) })
          : how === undefined
            ? t("card.counted", { count, place: territoryName(scenario, from) })
            : t("card.countedBy", { count, how, place: territoryName(scenario, from) })
      ),
    ...((operation?.aircraftIds.length ?? 0) > 0
      ? [t("card.countedSupport", { count: operation?.aircraftIds.length ?? 0 })]
      : []),
    ...(estimate?.kind === "battle" ? [t("card.attackTires")] : []),
    ...leftBehind(
      scenario,
      view,
      factionId,
      extra.map((order) => order.from),
      planned,
      extra
    )
  ];
  return {
    ...(estimate?.kind === "battle" ? { die: dieEffects(scenario, estimate.modifiers).effects } : {}),
    lines,
    ...(odds === undefined ? {} : { odds }),
    title
  };
}

/** Withdraw's forecast: where the units fall back to, and what they leave. */
export function withdrawForecast(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  from: TerritoryId,
  to: TerritoryId,
  planned: readonly Order[],
  extra: readonly Order[]
): ForecastView {
  return {
    lines: [
      t("card.counted", { count: extra.length, place: territoryName(scenario, from) }),
      ...leftBehind(scenario, view, factionId, [from], planned, extra)
    ],
    title: t("card.titleWithdraw", { place: territoryName(scenario, to) })
  };
}

/** Disband's forecast: who goes, what it saves, and that nothing comes back. */
export function disbandForecast(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  unitIds: readonly UnitId[],
  planned: readonly Order[]
): ForecastView {
  const upkeep = sumResources(...unitIds.map((unitId) => findTypeOfUnit(scenario, view.raised, unitId)?.upkeep ?? {}));
  const saves =
    scenario.upkeep !== undefined && scenario.resources.some((resource) => (upkeep[resource.id] ?? 0) !== 0);
  const extra = unitIds.map((unitId): Order => ({ factionId, kind: "disband", unitId }));
  const origins = unitIds.flatMap((unitId) => view.units[unitId]?.territoryId ?? []);
  return {
    lines: [
      unitIds.length <= 3
        ? unitIds.map((unitId) => unitName(scenario, unitId)).join(", ")
        : t("card.unitCount", { count: unitIds.length }),
      t("card.noRefund"),
      ...(saves ? [t("card.upkeepSaved", { amount: amountText(scenario, upkeep, ", ") })] : []),
      ...leftBehind(scenario, view, factionId, origins, planned, extra)
    ],
    title: t("card.titleDisband", { count: unitIds.length })
  };
}

/** Sack's forecast. */
export function sackForecast(scenario: Scenario, unitId: UnitId): ForecastView {
  return {
    lines: [t("card.sackGoes"), t("card.sackNext")],
    title: t("card.titleSack", { unit: unitName(scenario, unitId) })
  };
}

const missionKeys = {
  patrol: "card.missionPatrol",
  raid: "card.missionRaid",
  recon: "card.missionRecon",
  support: "card.missionSupport"
} as const satisfies Readonly<Record<AirMissionKind, MessageKey>>;

const missionHintKeys = {
  patrol: "card.hintPatrol",
  raid: "card.hintRaid",
  recon: "card.hintRecon",
  support: "card.hintSupport"
} as const satisfies Readonly<Record<AirMissionKind, MessageKey>>;

/** A mission's name, as the orders call it. */
export function missionName(kind: AirMissionKind): string {
  return t(missionKeys[kind]);
}

/** A mission's hint, eight words or fewer. */
export function missionHint(kind: AirMissionKind): string {
  return t(missionHintKeys[kind]);
}

/** What a raid's roll may bring, in the table's order. */
export interface RaidChances {
  readonly antiAir: number;
  readonly chances: Readonly<Record<RaidOutcome, number>>;
  readonly fightersInReach: number;
}

/** A mission's forecast. Air Support shows the odds of the attack it joins; a raid its chances. */
export function flyForecast(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  order: AirMissionOrder,
  planned: readonly Order[],
  raid?: RaidChances
): ForecastView {
  const { mission } = order;
  const where = missionPlace(scenario, mission);
  const title = t("card.titleFly", { mission: missionName(mission.kind), place: where });
  switch (mission.kind) {
    case "support": {
      const operation = operationOn(scenario, view, factionId, mission.territoryId, planned, [order]);
      const odds = oddsOf(operation?.estimate);
      return {
        lines: [operation === undefined ? t("card.supportAlone") : t("card.supportJoins")],
        ...(odds === undefined ? {} : { odds }),
        title
      };
    }
    case "raid": {
      if (raid === undefined) return { lines: [missionHint("raid")], title };
      const chances = (Object.entries(raid.chances) as [RaidOutcome, number][])
        .filter(([, chance]) => chance > 0)
        .map(([outcome, chance]) => `${raidResultNames[outcome]} ${formatNumber(chance, { style: "percent" })}`)
        .join(` ${glyphs.dot} `);
      return {
        lines: [
          t("card.antiAir", { count: raid.antiAir }),
          ...(raid.fightersInReach > 0 ? [t("card.fighters", { count: raid.fightersInReach })] : []),
          chances
        ],
        title
      };
    }
    default:
      return { lines: [missionHint(mission.kind)], title };
  }
}

/** The place a mission flies over, its district named for a raid. */
export function missionPlace(scenario: Scenario, mission: AirMission): string {
  return mission.kind === "raid"
    ? districtName(scenario, mission.subTerritoryId)
    : territoryName(scenario, mission.territoryId);
}

/** The missions an aircraft's type flies, in the order its type lists them: the first is its default. */
export function missionsOf(scenario: Scenario, view: GameState, unitId: UnitId): readonly AirMissionKind[] {
  return findTypeOfUnit(scenario, view.raised, unitId)?.air?.missions ?? [];
}

/** A route's name in Change route: how it goes, or straight there for a plain step. */
export function routeName(scenario: Scenario, choice: RouteChoice): string {
  return routeHow(scenario, choice) ?? t("card.routeStep");
}
