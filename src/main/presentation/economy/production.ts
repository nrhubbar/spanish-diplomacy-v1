import { buildChoices, recruitChoices } from "../../engine/actions";
import { recruitPrice } from "../../engine/manifest/effects";
import { currentLevel, isCapital, projectKey, projectPrice, sameProject } from "../../engine/economy/catalogue";
import { requireUnitType } from "../../engine/lookup";
import { recruitSiteProblem } from "../../engine/recruitment/sites";
import type {
  BuildingIcon,
  BuildProject,
  FactionId,
  GameState,
  Order,
  Refusal,
  Resources,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitSymbol,
  UnitTypeId
} from "../../engine/types";
import { formatNumber, t } from "../../i18n";
import "../../i18n/en/buy";
import "../../i18n/en/card";
import { amountText, projectBaseName, projectEffectText, projectName } from "./amounts";
import { glyphs } from "../words/glyphs";
import { refusalText } from "../words/refusals";
import { subTerritoryName } from "../board/routes";

/**
 * The words of the place card's Recruit and Build sections. The engine says what
 * each place can raise and build and why not (`recruitChoices`, `buildChoices`); these word the rows.
 */

/** Men as the header counts them: "700", "1k", "2.5k". */
export function menText(men: number): string {
  return men < 1000 ? formatNumber(men) : `${formatNumber(men / 1000, { maximumFractionDigits: 1 })}k`;
}

/** "Infantry regiment · 4-6", "6 Funds, 1k men · 2 turns". */
export function recruitTerms(
  scenario: Scenario,
  unitTypeId: UnitTypeId,
  price?: Resources
): { readonly name: string; readonly terms: string; readonly values: string } {
  const type = requireUnitType(scenario, unitTypeId);
  const cost = type.recruit === undefined ? "" : amountText(scenario, price ?? type.recruit.cost, ", ");
  return {
    name: type.name,
    terms: t("card.recruitTerms", {
      cost,
      men: menText(type.recruit?.establishment ?? 0),
      turns: type.recruit?.trainingTurns ?? 0
    }),
    values: `${String(type.attack)}-${String(type.defence)}`
  };
}

/** "6 Funds · ready on turn 4": what a project costs and the turn it would stand. */
function projectTerms(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  project: BuildProject,
  turn: number
): string {
  const price = projectPrice(scenario, view, factionId, project);
  return `${price === undefined ? "" : `${amountText(scenario, price, ", ")} ${glyphs.dot} `}${t("card.readyOn", { turn })}`;
}

/** Refusals that say the project is simply not for this district now; such rows are left out. */
const notHere: ReadonlySet<Refusal["code"]> = new Set([
  "already-built",
  "already-queued",
  "max-level",
  "project-unavailable",
  "not-buildable-here",
  "needs-capital",
  "needs-city",
  "needs-port"
]);

/*
 * The place card's Recruit and Build sections. Every row keeps its place and size
 * whatever is ordered: which rows show is judged without this turn's orders, a row's reason has a
 * line of its own, and what is ordered, in training or being built is listed under the rows.
 */

/** A plan's entries: the orders given this turn, each with the key Remove takes. */
type Entries<K extends string> = readonly { readonly key: K; readonly order: Order }[];

/** One type the side raises: its NATO symbol, values, terms, how many are ordered here, and why one more can't be. */
export interface RecruitTypeRow {
  readonly name: string;
  readonly quantity: number;
  readonly reason?: string;
  readonly symbol?: UnitSymbol;
  readonly terms: string;
  readonly unitTypeId: UnitTypeId;
  /** Attack-defence, "4-6". */
  readonly values: string;
}

/** The Recruit section's types, or why the place can raise none (what is coming is `placeQueue`'s). */
export interface RecruitView {
  /** Why nothing can be raised here at all; the types are then left out. */
  readonly blocked?: string;
  readonly rows: readonly RecruitTypeRow[];
}

/** A type locked here, for want of a building or track say. Orders can't change that, so these rows go last and stay there. */
function isLocked(refusal: Refusal): boolean {
  return refusal.code === "recruit-locked";
}

/**
 * The Recruit section's types. Every type the side raises is a row, those locked here
 * last, greyed with what they need, each with how many are ordered here this turn.
 */
export function recruitView<K extends string>(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  entries: Entries<K>
): RecruitView {
  const byType = new Map<UnitTypeId, number>();
  for (const { order } of entries) {
    if (order.kind === "recruit" && order.territoryId === territoryId)
      byType.set(order.unitTypeId, (byType.get(order.unitTypeId) ?? 0) + 1);
  }
  const site = recruitSiteProblem(scenario, view, factionId, territoryId);
  if (site !== undefined) return { blocked: refusalText(scenario, site), rows: [] };
  const choices = recruitChoices(
    scenario,
    view,
    factionId,
    territoryId,
    entries.map((entry) => entry.order)
  );
  const rows = choices.map(({ availability, unitTypeId }): RecruitTypeRow => {
    const { symbol } = requireUnitType(scenario, unitTypeId);
    return {
      ...recruitTerms(scenario, unitTypeId, recruitPrice(scenario, view, factionId, unitTypeId)),
      quantity: byType.get(unitTypeId) ?? 0,
      ...(availability.ok ? {} : { reason: refusalText(scenario, availability.refusal) }),
      ...(symbol === undefined ? {} : { symbol }),
      unitTypeId
    };
  });
  const locked = new Set(
    choices.flatMap((choice) =>
      !choice.availability.ok && isLocked(choice.availability.refusal) ? [choice.unitTypeId] : []
    )
  );
  return {
    rows: [...rows.filter((row) => !locked.has(row.unitTypeId)), ...rows.filter((row) => locked.has(row.unitTypeId))]
  };
}

/** The picture a project shows: the one its building or track names in the scenario, else its kind's. */
export type BuildIcon = BuildingIcon | "building" | "development" | "port" | "rail";

/** A project's picture. */
export function projectIcon(scenario: Scenario, project: BuildProject): BuildIcon {
  switch (project.kind) {
    case "building":
      return scenario.index.buildings.get(project.buildingId)?.icon ?? "building";
    case "development":
      return scenario.index.development.get(project.developmentId)?.icon ?? "development";
    case "improvement":
      return project.improvement;
    case "link":
      return "rail";
  }
}

/** A project's picture and the name it is spoken by. */
export interface ProjectPicture {
  readonly icon: BuildIcon;
  readonly label: string;
}

/** A project's picture and name, for its row and its place in a queue. */
export function projectPicture(scenario: Scenario, project: BuildProject): ProjectPicture {
  return { icon: projectIcon(scenario, project), label: projectBaseName(scenario, project) };
}

/** One project a district can take: its picture, name, cost and the turn it would stand, what it does, and why not. */
export interface ProjectRow {
  readonly effect?: string;
  readonly id: string;
  readonly name: string;
  readonly picture: ProjectPicture;
  readonly project: BuildProject;
  readonly reason?: string;
  readonly subTerritoryId: SubTerritoryId;
  readonly terms: string;
}

/** One district's part of the Build section. */
export interface BuildDistrict {
  /** The territory's capital district: first. */
  readonly capital: boolean;
  readonly name: string;
  readonly rows: readonly ProjectRow[];
  readonly subTerritoryId: SubTerritoryId;
}

/** A build in a district's line, earlier turns' or this turn's, for naming the next level. */
interface QueuedBuild {
  readonly project: BuildProject;
}

/**
 * The Build section, a part per district the side holds here, the capital's first.
 * Each project's picture, cost and the turn it would stand (the builds themselves are
 * `placeQueue`'s). A project just ordered keeps its row, greyed with its reason or named at its next level.
 */
export function buildDistricts<K extends string>(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  entries: Entries<K>
): readonly BuildDistrict[] {
  const rowKey = (subTerritoryId: SubTerritoryId, project: BuildProject): string =>
    `${subTerritoryId}:${projectKey(project)}`;
  const shown = new Set(
    buildChoices(scenario, view, factionId, territoryId, [])
      .filter((choice) => choice.availability.ok || !notHere.has(choice.availability.refusal.code))
      .map((choice) => rowKey(choice.subTerritoryId, choice.project))
  );
  const choices = buildChoices(
    scenario,
    view,
    factionId,
    territoryId,
    entries.map((entry) => entry.order)
  );
  const held = (scenario.index.subTerritoriesByTerritory.get(territoryId) ?? []).flatMap((sub) => {
    const site = view.subTerritories[sub.id];
    return site !== undefined && choices.some((choice) => choice.subTerritoryId === sub.id) ? [{ site, sub }] : [];
  });
  const districts = held.map(({ site, sub }): BuildDistrict => {
    const ordered = entries.flatMap(({ order }): QueuedBuild[] =>
      order.kind === "build" && order.subTerritoryId === sub.id ? [{ project: order.project }] : []
    );
    const all: readonly QueuedBuild[] = [...site.queue, ...ordered];
    const levelBefore = (project: BuildProject, at: number): number =>
      currentLevel(site, project) + all.slice(0, at).filter((item) => sameProject(item.project, project)).length;
    const rows = choices
      .filter((choice) => choice.subTerritoryId === sub.id && shown.has(rowKey(sub.id, choice.project)))
      .map(({ availability, finishesOnTurn, project }): ProjectRow => {
        const effect = projectEffectText(scenario, project);
        // Filled by this turn's orders: named as the last one ordered, so the row and its build agree.
        const full = !availability.ok && notHere.has(availability.refusal.code);
        return {
          ...(effect === undefined ? {} : { effect }),
          id: rowKey(sub.id, project),
          name: projectName(scenario, site, project, levelBefore(project, all.length) - (full ? 1 : 0)),
          picture: projectPicture(scenario, project),
          project,
          ...(availability.ok ? {} : { reason: refusalText(scenario, availability.refusal) }),
          subTerritoryId: sub.id,
          terms: projectTerms(scenario, view, factionId, project, finishesOnTurn)
        };
      });
    return {
      capital: isCapital(scenario, sub),
      name: subTerritoryName(scenario, sub.id),
      rows,
      subTerritoryId: sub.id
    };
  });
  return [...districts.filter((district) => district.capital), ...districts.filter((district) => !district.capital)];
}
