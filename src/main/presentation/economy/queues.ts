import { queueFinishTurns } from "../../engine/actions/production";
import { currentLevel, projectCost, sameProject } from "../../engine/economy/catalogue";
import { isContested } from "../../engine/economy/holdings";
import { requireUnitType } from "../../engine/lookup";
import type {
  BuildProject,
  FactionId,
  GameState,
  Order,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitSymbol,
  UnitTypeId
} from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/buy";
import { projectName } from "./amounts";
import { subTerritoryName } from "../board/routes";
import { projectPicture, type ProjectPicture } from "./production";
import { territoryName } from "../words/names";

/**
 * What a side has coming, as queues. The units training and ordered this
 * turn in each place, and each district's builds, earlier turns' first then this turn's, every
 * one with the turn it is ready, the turns left and its progress. The place card's Recruit and
 * Build sections lead with a place's part (`placeQueue`); the Production card lists them all
 * (`sideQueues`). This turn's orders carry the keys Remove takes; earlier work has none.
 */

/** Where a queued item stands. */
export type QueueStage = "building" | "ordered" | "paused" | "training" | "waiting";

/** What a row is drawn with: a unit's NATO marker or a project's picture. */
export type QueueIcon =
  | { readonly kind: "unit"; readonly symbol?: UnitSymbol }
  | { readonly kind: "project"; readonly picture: ProjectPicture };

/** One queued item, or this turn's recruits of one type. */
export interface QueueRow<K extends string> {
  /** The district a build stands in; recruits train in the place itself. */
  readonly district?: string;
  /** Turns of work done, of `total`. */
  readonly done: number;
  readonly icon: QueueIcon;
  readonly id: string;
  /** This turn's orders the row is made of, which Remove takes out; none for earlier work. */
  readonly keys: readonly K[];
  readonly kind: "build" | "recruit";
  readonly name: string;
  /** The turn at whose end it is ready; none while paused. */
  readonly readyTurn?: number;
  readonly stage: QueueStage;
  /** "Under way, ready on turn 4". */
  readonly status: string;
  readonly subTerritoryId?: SubTerritoryId;
  readonly territoryId: TerritoryId;
  readonly total: number;
  /** Turns until it is ready, this one counted; while paused, the turns of work left. */
  readonly turnsLeft: number;
}

/** A place's part: its recruits, then its builds. */
export interface PlaceQueue<K extends string> {
  readonly builds: readonly QueueRow<K>[];
  readonly name: string;
  readonly recruits: readonly QueueRow<K>[];
  readonly territoryId: TerritoryId;
}

/** A plan's entries: this turn's orders, each with the key Remove takes. */
type Entries<K extends string> = readonly { readonly key: K; readonly order: Order }[];

function statusOf(stage: QueueStage, kind: QueueRow<string>["kind"], turn: number | undefined): string {
  if (stage === "paused" || turn === undefined) return t(kind === "recruit" ? "buy.trainingPaused" : "buy.buildPaused");
  switch (stage) {
    case "building":
      return t("buy.buildingReady", { turn });
    case "ordered":
      return t("buy.orderedReady", { turn });
    case "training":
      return t("buy.trainingReady", { turn });
    case "waiting":
      return t("buy.waitingReady", { turn });
  }
}

/** This turn's recruits by type, then the side's units training in the place. A recruit trains from reveal and loses a turn at each turn's end. */
function recruitRows<K extends string>(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  entries: Entries<K>
): readonly QueueRow<K>[] {
  const byType = new Map<UnitTypeId, K[]>();
  for (const { key, order } of entries) {
    if (order.kind === "recruit" && order.factionId === factionId && order.territoryId === territoryId)
      byType.set(order.unitTypeId, [...(byType.get(order.unitTypeId) ?? []), key]);
  }
  const row = (
    id: string,
    unitTypeId: UnitTypeId,
    keys: readonly K[],
    turnsLeft: number,
    paused: boolean
  ): QueueRow<K> => {
    const type = requireUnitType(scenario, unitTypeId);
    const total = Math.max(type.recruit?.trainingTurns ?? 1, 1);
    const left = Math.max(turnsLeft, 1);
    const stage: QueueStage = paused ? "paused" : keys.length > 0 ? "ordered" : "training";
    const readyTurn = paused ? undefined : state.turnNumber + left - 1;
    return {
      done: Math.min(Math.max(total - turnsLeft, 0), total),
      icon: { kind: "unit", ...(type.symbol === undefined ? {} : { symbol: type.symbol }) },
      id,
      keys,
      kind: "recruit",
      name: keys.length > 0 ? t("buy.times", { count: keys.length, name: type.name }) : type.name,
      ...(readyTurn === undefined ? {} : { readyTurn }),
      stage,
      status: statusOf(stage, "recruit", readyTurn),
      territoryId,
      total,
      turnsLeft: left
    };
  };
  const ordered = [...byType].map(([unitTypeId, keys]) =>
    row(
      `ordered:${unitTypeId}`,
      unitTypeId,
      keys,
      requireUnitType(scenario, unitTypeId).recruit?.trainingTurns ?? 1,
      false
    )
  );
  const training = state.training
    .filter((item) => item.factionId === factionId && item.territoryId === territoryId)
    .map((item) => row(`training:${item.unitId}`, item.typeId, [], item.turnsLeft, item.paused));
  return [...ordered, ...training];
}

/** A build in a district's line: from an earlier turn, or this turn's with its key. */
interface QueuedBuild<K extends string> {
  readonly key?: K;
  readonly progress: number;
  readonly project: BuildProject;
}

/** Each district's builds the side holds in the place, the head under way and the rest waiting, then this turn's; all paused while the place is contested. */
function buildRows<K extends string>(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  entries: Entries<K>
): readonly QueueRow<K>[] {
  const paused = isContested(scenario, state.subTerritories, territoryId);
  return (scenario.index.subTerritoriesByTerritory.get(territoryId) ?? []).flatMap((sub) => {
    const site = state.subTerritories[sub.id];
    if (site?.holder !== factionId) return [];
    const ordered = entries.flatMap(({ key, order }): QueuedBuild<K>[] =>
      order.kind === "build" && order.subTerritoryId === sub.id ? [{ key, progress: 0, project: order.project }] : []
    );
    const all: readonly QueuedBuild<K>[] = [
      ...site.queue.map(({ progress, project }) => ({ progress, project })),
      ...ordered
    ];
    const levelBefore = (project: BuildProject, at: number): number =>
      currentLevel(site, project) + all.slice(0, at).filter((item) => sameProject(item.project, project)).length;
    return queueFinishTurns(scenario, state.turnNumber, all).map(
      ({ finishesOnTurn, key, progress, project }, at): QueueRow<K> => {
        const stage: QueueStage = paused ? "paused" : key !== undefined ? "ordered" : at === 0 ? "building" : "waiting";
        const total = Math.max(projectCost(scenario, project)?.turns ?? 1, 1);
        const done = Math.min(progress, total);
        return {
          district: subTerritoryName(scenario, sub.id),
          done,
          icon: { kind: "project", picture: projectPicture(scenario, project) },
          id: key ?? `${sub.id}:${String(at)}`,
          keys: key === undefined ? [] : [key],
          kind: "build",
          name: projectName(scenario, site, project, levelBefore(project, at)),
          ...(paused ? {} : { readyTurn: finishesOnTurn }),
          stage,
          status: statusOf(stage, "build", paused ? undefined : finishesOnTurn),
          subTerritoryId: sub.id,
          territoryId,
          total,
          turnsLeft: paused ? Math.max(total - done, 1) : Math.max(finishesOnTurn - state.turnNumber + 1, 1)
        };
      }
    );
  });
}

/** A place's queues: its recruits (this turn's by type, then those training) and its districts' builds. */
export function placeQueue<K extends string>(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  entries: Entries<K> = []
): PlaceQueue<K> {
  return {
    builds: buildRows(scenario, state, factionId, territoryId, entries),
    name: territoryName(scenario, territoryId),
    recruits: recruitRows(scenario, state, factionId, territoryId, entries),
    territoryId
  };
}

/** Every place with something in its queues for the side, in the scenario's order. */
export function sideQueues<K extends string>(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  entries: Entries<K> = []
): readonly PlaceQueue<K>[] {
  return scenario.territories
    .map((territory) => placeQueue(scenario, state, factionId, territory.id, entries))
    .filter((place) => place.recruits.length > 0 || place.builds.length > 0);
}
