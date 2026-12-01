import { buildChoices, recruitChoices } from "../engine/actions";
import { projectCost } from "../engine/economy/catalogue";
import { requireUnitType } from "../engine/lookup";
import type { BuildProject, FactionId, GameState, Order, RecruitRequirement, Refusal, Scenario, SubTerritoryId, TerritoryId, UnitTypeId } from "../engine/types";
import { formatList, formatNumber, t } from "../i18n";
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

/** One type to raise: its values, its terms, how many are ordered, and why one more can't be. */
export interface RecruitRow {
  readonly name: string;
  readonly quantity: number;
  readonly reason?: string;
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
export function recruitTerms(scenario: Scenario, unitTypeId: UnitTypeId): { readonly name: string; readonly terms: string; readonly values: string } {
  const type = requireUnitType(scenario, unitTypeId);
  const cost = type.recruit === undefined ? "" : amountText(scenario, type.recruit.cost, ", ");
  return {
    name: type.name,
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

/** One project a district can take: its name, terms, when it would stand, and why not. */
export interface BuildRow {
  readonly effect?: string;
  readonly name: string;
  readonly project: BuildProject;
  readonly reason?: string;
  readonly subTerritoryId: SubTerritoryId;
  readonly terms: string;
}

/** A project ordered this turn, with the keys Remove takes out. */
export interface QueuedRow<K extends string> {
  readonly key: K;
  readonly name: string;
}

/** One district's part of the Build list. */
export interface BuildGroup<K extends string> {
  readonly name: string;
  readonly queued: readonly QueuedRow<K>[];
  readonly rows: readonly BuildRow[];
  readonly subTerritoryId: SubTerritoryId;
  /** Work queued on earlier turns, still under way. */
  readonly underWay: readonly string[];
}

/** Refusals that say the project is simply not for this district now; such rows are left out. */
const notHere: ReadonlySet<Refusal["code"]> = new Set(["already-built", "already-queued", "max-level", "project-unavailable", "not-buildable-here", "needs-capital", "needs-city"]);

/**
 * $5, X3, U-14: the Build list, by district. Each project's cost and the turn it would stand;
 * those this turn has ordered, with Remove; and work under way from earlier turns.
 */
export function buildGroups<K extends string>(scenario: Scenario, view: GameState, factionId: FactionId, territoryId: TerritoryId, planned: readonly Order[], entries: readonly { readonly key: K; readonly order: Order }[]): readonly BuildGroup<K>[] {
  const choices = buildChoices(scenario, view, factionId, territoryId, planned);
  const districts = [...new Set(choices.map((choice) => choice.subTerritoryId))];
  return districts.map((subTerritoryId): BuildGroup<K> => {
    const site = view.subTerritories[subTerritoryId];
    const rows = choices
      .filter((choice) => choice.subTerritoryId === subTerritoryId && (choice.availability.ok || !notHere.has(choice.availability.refusal.code)))
      .map(({ availability, finishesOnTurn, project }): BuildRow => {
        const cost = projectCost(scenario, project);
        const effect = projectEffectText(scenario, project);
        return {
          ...(effect === undefined ? {} : { effect }),
          name: projectName(scenario, site, project),
          project,
          ...(availability.ok ? {} : { reason: refusalText(scenario, availability.refusal) }),
          subTerritoryId,
          terms: `${cost === undefined ? "" : `${amountText(scenario, cost.cost, ", ")} ${glyphs.dot} `}${t("card.readyOn", { turn: finishesOnTurn })}`
        };
      });
    const queued = entries.flatMap(({ key, order }): QueuedRow<K>[] => (order.kind === "build" && order.subTerritoryId === subTerritoryId ? [{ key, name: projectName(scenario, site, order.project) }] : []));
    const underWay = (site?.queue ?? []).map((item) => projectName(scenario, site, item.project));
    return { name: subTerritoryName(scenario, subTerritoryId), queued, rows, subTerritoryId, underWay };
  });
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
