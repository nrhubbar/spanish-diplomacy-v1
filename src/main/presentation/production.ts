import { buildChoices, queueFinishTurns, recruitChoices } from "../engine/actions";
import { isCapital, projectCost, projectKey, queuedLevel } from "../engine/economy/catalogue";
import { isContested } from "../engine/economy/holdings";
import { requireUnitType } from "../engine/lookup";
import type { BuildProject, FactionId, GameState, Order, RecruitRequirement, Refusal, Scenario, SubTerritoryId, TerritoryId, UnitSymbol, UnitTypeId } from "../engine/types";
import { formatList, formatNumber, t } from "../i18n";
import "../i18n/en/buy";
import "../i18n/en/card";
import { amountText, projectEffectText, projectName } from "./economy";
import { glyphs } from "./glyphs";
import { refusalText, requirementName } from "./refusals";
import { subTerritoryName } from "./movement";

/**
 * U-5: the Recruit and Build lists (pattern 2). The engine says what each place can raise and
 * build and why not (`recruitChoices`, `buildChoices`); these word the rows. What a place can't
 * raise for want of a building folds into one row per building it needs.
 */

/** Men as the header counts them: "700", "1k", "2.5k". */
export function menText(men: number): string {
  return men < 1000 ? formatNumber(men) : `${formatNumber(men / 1000, { maximumFractionDigits: 1 })}k`;
}

/** One type to raise: its values, its terms, its NATO symbol, how many are ordered, and why one more can't be. */
export interface RecruitRow {
  readonly name: string;
  readonly quantity: number;
  readonly reason?: string;
  readonly symbol?: UnitSymbol;
  readonly terms: string;
  readonly unitTypeId: UnitTypeId;
  readonly values: string;
}

/** Types this place can't raise until it has a building: one row per building missing. */
export interface MissingRow {
  readonly needs: string;
  readonly types: string;
}

export interface RecruitList {
  readonly missing: readonly MissingRow[];
  readonly rows: readonly RecruitRow[];
}

function missingOf(refusal: Refusal): readonly RecruitRequirement[] {
  if (refusal.code !== "recruit-locked") return [];
  return refusal.refusals.flatMap((each) => (each.code === "requirements-missing" ? each.missing : []));
}

/** "Infantry regiment · 4-6", "6 Funds, 1k men · 2 turns". */
export function recruitTerms(scenario: Scenario, unitTypeId: UnitTypeId): { readonly name: string; readonly symbol?: UnitSymbol; readonly terms: string; readonly values: string } {
  const type = requireUnitType(scenario, unitTypeId);
  const cost = type.recruit === undefined ? "" : amountText(scenario, type.recruit.cost, ", ");
  return {
    name: type.name,
    ...(type.symbol === undefined ? {} : { symbol: type.symbol }),
    terms: t("card.recruitTerms", { cost, men: menText(type.recruit?.establishment ?? 0), turns: type.recruit?.trainingTurns ?? 0 }),
    values: `${String(type.attack)}-${String(type.defence)}`
  };
}

/**
 * R2-R7: the place's Recruit list. A type locked only for want of buildings joins its building's
 * row (unless some are ordered, so its − stays in reach); the rest are rows, greyed with
 * their reason when one more can't be added.
 */
export function recruitList(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId, planned: readonly Order[], quantityOf: (unitTypeId: UnitTypeId) => number): RecruitList {
  const rows: RecruitRow[] = [];
  const needs = new Map<string, string[]>();
  for (const { availability, unitTypeId } of recruitChoices(scenario, view, factionId, territoryId, planned)) {
    const quantity = quantityOf(unitTypeId);
    const missing = availability.ok ? [] : missingOf(availability.refusal);
    const words = recruitTerms(scenario, unitTypeId);
    if (missing.length > 0 && quantity === 0) {
      const key = formatList(missing.map((requirement) => requirementName(scenario, requirement)));
      needs.set(key, [...(needs.get(key) ?? []), words.name]);
      continue;
    }
    rows.push({ ...words, quantity, ...(availability.ok ? {} : { reason: refusalText(scenario, availability.refusal) }), unitTypeId });
  }
  return { missing: [...needs].map(([needed, types]) => ({ needs: t("card.needs", { needed }), types: types.join(", ") })), rows };
}

/** The icon a project shows: one per building and development the scenarios name, then one per kind. */
export type BuildIcon =
  | "airfield" | "barracks" | "building" | "depot" | "development" | "factory" | "farms" | "fortifications" | "fortress" | "foundry"
  | "hospital" | "mines" | "paved-airfield" | "port" | "rail" | "rail-yard" | "remount" | "trade";

/** Art, not rules: a known id gets its own picture; anything else falls back to its kind's. */
const iconsById: Readonly<Record<string, BuildIcon>> = {
  airfield: "airfield",
  arsenal: "foundry",
  barracks: "barracks",
  depot: "depot",
  factory: "factory",
  farmland: "farms",
  farms: "farms",
  fortifications: "fortifications",
  fortress: "fortress",
  hospital: "hospital",
  manufactories: "factory",
  mines: "mines",
  "paved-airfield": "paved-airfield",
  "rail-yard": "rail-yard",
  "remount-depot": "remount",
  trade: "trade"
};

/** A project's icon. */
export function projectIcon(project: BuildProject): BuildIcon {
  switch (project.kind) {
    case "building":
      return iconsById[project.buildingId] ?? "building";
    case "development":
      return iconsById[project.developmentId] ?? "development";
    case "improvement":
      return project.improvement;
    case "link":
      return "rail";
  }
}

/** One project a district can take: its name, icon, terms, when it would stand, and why not. */
export interface BuildRow {
  readonly effect?: string;
  readonly icon: BuildIcon;
  readonly id: string;
  readonly name: string;
  readonly project: BuildProject;
  readonly reason?: string;
  readonly subTerritoryId: SubTerritoryId;
  readonly terms: string;
}

/** Where a district's work stands: the head under way, the rest waiting, this turn's own ordered. */
export type BuildStage = "building" | "ordered" | "paused" | "waiting";

/** One line of a district's builds: under way or waiting from earlier turns, or ordered this turn (with the key Remove takes). */
export interface BuildQueueRow<K extends string> {
  readonly icon: BuildIcon;
  readonly id: string;
  readonly key?: K;
  readonly name: string;
  readonly stage: BuildStage;
  readonly status: string;
}

/** One district's part of the Build list. */
export interface BuildGroup<K extends string> {
  /** The territory's capital district, open first. */
  readonly capital: boolean;
  readonly name: string;
  /** Its builds in the order they stand: earlier turns' first, then this turn's. */
  readonly queue: readonly BuildQueueRow<K>[];
  readonly rows: readonly BuildRow[];
  readonly subTerritoryId: SubTerritoryId;
}

/** Refusals that say the project is simply not for this district now; such rows are left out. */
const notHere: ReadonlySet<Refusal["code"]> = new Set(["already-built", "already-queued", "max-level", "project-unavailable", "not-buildable-here", "needs-capital", "needs-city"]);

function stageText(stage: BuildStage, turn: number): string {
  switch (stage) {
    case "building":
      return t("buy.buildingReady", { turn });
    case "ordered":
      return t("buy.orderedReady", { turn });
    case "paused":
      return t("buy.buildPaused");
    case "waiting":
      return t("buy.waitingReady", { turn });
  }
}

/**
 * $5, X3, U-14: the Build list, by district. Each project's icon, cost and the turn it would
 * stand, then the district's builds: those of earlier turns, under way or waiting, and this
 * turn's, with Remove, each with the turn it stands. Which rows show is judged without this
 * turn's orders, so ordering one never adds or takes away a row: a project just ordered stays,
 * greyed with its reason, and its build joins the list under the rows.
 */
export function buildGroups<K extends string>(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId, planned: readonly Order[], entries: readonly { readonly key: K; readonly order: Order }[]): readonly BuildGroup<K>[] {
  const keyOf = (subTerritoryId: SubTerritoryId, project: BuildProject): string => `${subTerritoryId}:${projectKey(project)}`;
  const shown = new Set(buildChoices(scenario, view, factionId, territoryId, [])
    .filter((choice) => choice.availability.ok || !notHere.has(choice.availability.refusal.code))
    .map((choice) => keyOf(choice.subTerritoryId, choice.project)));
  const choices = buildChoices(scenario, view, factionId, territoryId, planned);
  const paused = isContested(scenario, view.subTerritories, territoryId);
  const districts = [...new Set(choices.map((choice) => choice.subTerritoryId))];
  return districts.map((subTerritoryId): BuildGroup<K> => {
    const site = view.subTerritories[subTerritoryId];
    const earlier = site?.queue ?? [];
    const ordered = entries.flatMap(({ key, order }) => (order.kind === "build" && order.subTerritoryId === subTerritoryId ? [{ key, project: order.project }] : []));
    const all = [...earlier.map((item) => ({ progress: item.progress, project: item.project })), ...ordered.map(({ project }) => ({ progress: 0, project }))];
    const finishes = queueFinishTurns(scenario, view.turnNumber, all);
    const nameAt = (project: BuildProject, at: number): string =>
      projectName(scenario, site, project, site === undefined ? undefined : queuedLevel({ ...site, queue: all.slice(0, at).map((item) => ({ factionId, paid: {}, ...item })) }, project));
    const queue = all.map((item, at): BuildQueueRow<K> => {
      const mine = ordered[at - earlier.length];
      const stage: BuildStage = paused ? "paused" : mine !== undefined ? "ordered" : at === 0 ? "building" : "waiting";
      return {
        icon: projectIcon(item.project),
        id: mine?.key ?? `${subTerritoryId}:${String(at)}`,
        ...(mine === undefined ? {} : { key: mine.key }),
        name: nameAt(item.project, at),
        stage,
        status: stageText(stage, finishes[at] ?? view.turnNumber)
      };
    });
    const rows = choices
      .filter((choice) => choice.subTerritoryId === subTerritoryId && shown.has(keyOf(subTerritoryId, choice.project)))
      .map(({ availability, finishesOnTurn, project }): BuildRow => {
        const cost = projectCost(scenario, project);
        const effect = projectEffectText(scenario, project);
        return {
          ...(effect === undefined ? {} : { effect }),
          icon: projectIcon(project),
          id: keyOf(subTerritoryId, project),
          name: nameAt(project, all.length),
          project,
          ...(availability.ok ? {} : { reason: refusalText(scenario, availability.refusal) }),
          subTerritoryId,
          terms: `${cost === undefined ? "" : `${amountText(scenario, cost.cost, ", ")} ${glyphs.dot} `}${t("card.readyOn", { turn: finishesOnTurn })}`
        };
      });
    const definition = scenario.index.subTerritories.get(subTerritoryId);
    return { capital: definition !== undefined && isCapital(scenario, definition), name: subTerritoryName(scenario, subTerritoryId), queue, rows, subTerritoryId };
  });
}

/** One line of a place's recruits: this turn's of a type, or one unit in training. */
export interface RecruitQueueRow<K extends string> {
  readonly id: string;
  /** This turn's orders of the type, which Remove takes out. */
  readonly keys: readonly K[];
  readonly name: string;
  readonly symbol?: UnitSymbol;
  readonly status: string;
}

/**
 * X7, R2: what a place has coming: this turn's recruits by type, then the side's units in
 * training there, each with the turn at whose end it is ready (or paused while contested).
 * Recruits start training at reveal and lose a turn at that turn's end.
 */
export function recruitQueue<K extends string>(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId, entries: readonly { readonly key: K; readonly order: Order }[]): readonly RecruitQueueRow<K>[] {
  const ready = (turnsLeft: number): number => view.turnNumber + Math.max(turnsLeft, 1) - 1;
  const byType = new Map<UnitTypeId, K[]>();
  for (const { key, order } of entries) {
    if (order.kind === "recruit" && order.factionId === factionId && order.territoryId === territoryId) byType.set(order.unitTypeId, [...(byType.get(order.unitTypeId) ?? []), key]);
  }
  const ordered = [...byType].map(([unitTypeId, keys]): RecruitQueueRow<K> => {
    const type = requireUnitType(scenario, unitTypeId);
    return {
      id: `ordered:${unitTypeId}`,
      keys,
      name: t("buy.times", { count: keys.length, name: type.name }),
      ...(type.symbol === undefined ? {} : { symbol: type.symbol }),
      status: t("buy.orderedReady", { turn: ready(type.recruit?.trainingTurns ?? 1) })
    };
  });
  const training = view.training
    .filter((item) => item.factionId === factionId && item.territoryId === territoryId)
    .map((item): RecruitQueueRow<K> => {
      const type = requireUnitType(scenario, item.typeId);
      return {
        id: `training:${item.unitId}`,
        keys: [],
        name: type.name,
        ...(type.symbol === undefined ? {} : { symbol: type.symbol }),
        status: item.paused ? t("buy.trainingPaused") : t("buy.trainingReady", { turn: ready(item.turnsLeft) })
      };
    });
  return [...ordered, ...training];
}

/** X7: the side's units training at a place, each with the turn at whose end it is ready, or paused. */
export function trainingHere(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId): readonly string[] {
  return view.training
    .filter((item) => item.factionId === factionId && item.territoryId === territoryId)
    .map((item) => {
      const type = requireUnitType(scenario, item.typeId).name;
      return item.paused ? t("card.trainingPaused", { type }) : t("card.training", { turn: view.turnNumber + Math.max(item.turnsLeft, 1) - 1, type });
    });
}
