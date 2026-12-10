import type { BounceCause, FactionId, GameState, MoveOrder, Scenario, TurnOutcome, UnitId } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/report";
import { battleTitle } from "../battle/grades";
import { refusalText } from "../words/refusals";
import { describeSystemOutcome, isSystemOutcome } from "./system/describe";
import { factionName, listNames, territoryName, unitName } from "../words/names";

/**
 * The turn report's lines for moves, holds, battles and the outcomes. Kept apart from
 * `text.ts`, which the planning screens load at start, so the report's words load with the report.
 */

type MoveOutcome = Extract<
  TurnOutcome,
  { readonly kind: "successful-move" | "bounced-move" | "disbanded-move" | "reinforcement-arrived" }
>;

/** Formations of one faction that share an outcome; `outcome` is the first of them. */
export interface OutcomeGroup {
  readonly outcome: TurnOutcome;
  readonly unitIds: readonly UnitId[];
}

/**
 * Moves of one faction along the same route with the same result form one group, so
 * formations that moved together read as one line. Other outcomes, battles included, stay one
 * per line.
 */
export function groupOutcomes(outcomes: readonly TurnOutcome[]): readonly OutcomeGroup[] {
  const groups = new Map<string, { readonly outcome: TurnOutcome; readonly unitIds: UnitId[] }>();
  outcomes.forEach((outcome, index) => {
    const key = isMoveOutcome(outcome) ? moveGroupKey(outcome) : `single:${String(index)}`;
    const ids = unitIdsOf(outcome);
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, { outcome, unitIds: ids });
    } else {
      existing.unitIds.push(...ids);
    }
  });
  return [...groups.values()];
}

function unitIdsOf(outcome: TurnOutcome): UnitId[] {
  if (isSystemOutcome(outcome)) return [];
  switch (outcome.kind) {
    case "no-move":
      return outcome.unitId === undefined ? [] : [outcome.unitId];
    case "recovered":
      return [outcome.unitId];
    case "battle":
      return [...outcome.attacker.armies, ...outcome.defender.armies].map((army) => army.unitId);
    case "rejected-order":
      return "unitId" in outcome.order ? [outcome.order.unitId] : [];
    default:
      return [outcome.order.unitId];
  }
}

function isMoveOutcome(outcome: TurnOutcome): outcome is MoveOutcome {
  return (
    outcome.kind === "successful-move" ||
    outcome.kind === "bounced-move" ||
    outcome.kind === "disbanded-move" ||
    outcome.kind === "reinforcement-arrived"
  );
}

function moveGroupKey(outcome: MoveOutcome): string {
  const { factionId, from, to } = outcome.order;
  const cause = outcome.kind === "successful-move" || outcome.kind === "reinforcement-arrived" ? null : outcome.cause;
  const captor = outcome.kind === "disbanded-move" ? outcome.capturedByFactionId : null;
  return JSON.stringify([outcome.kind, factionId, from, to, cause, captor]);
}

/**
 * Who stopped a move, as a sentence: "Durruti Column was turned back at Aragón by Northern
 * Insurgent Command." Given the turn's outcomes, a standoff also names where each opposing
 * faction came from, so a player can tell those moves from their own.
 */
export function bounceReason(
  scenario: Scenario,
  cause: BounceCause,
  context: {
    readonly count: number;
    readonly order: MoveOrder;
    readonly outcomes: readonly TurnOutcome[];
    readonly units: string;
  }
): string {
  const names = (ids: readonly FactionId[]) => listNames(ids.map((id) => factionName(scenario, id)));
  const values = { count: context.count, to: territoryName(scenario, context.order.to), units: context.units };
  switch (cause.kind) {
    case "standoff":
      return t("report.turnedBackStandoff", {
        ...values,
        sides: listNames(cause.opposingFactionIds.map((id) => standoffParty(scenario, id, context)))
      });
    case "held":
      return t("report.turnedBackBy", { ...values, sides: names(cause.holdingFactionIds) });
    case "head-on":
      return t("report.turnedBackHeadOn", { ...values, sides: names(cause.opposingFactionIds) });
  }
}

function standoffParty(
  scenario: Scenario,
  factionId: FactionId,
  context: { readonly order: MoveOrder; readonly outcomes: readonly TurnOutcome[] }
): string {
  const origins = [
    ...new Set(
      context.outcomes.flatMap((outcome) =>
        isMoveOutcome(outcome) && outcome.order.factionId === factionId && outcome.order.to === context.order.to
          ? [outcome.order.from]
          : []
      )
    )
  ];
  const side = factionName(scenario, factionId);
  return origins.length === 0
    ? side
    : t("report.from", { places: listNames(origins.map((id) => territoryName(scenario, id))), side });
}

/**
 * Who reads a report line, for the lines (`systemText/lines.ts`): the viewer, and the
 * turn's final state as that viewer sees it. Both are optional; without them a line names only
 * what its outcome and the scenario say.
 */
export interface ReportView {
  readonly state?: GameState;
  readonly viewer?: FactionId;
}

/** One report line for a single outcome; pass the turn's outcomes to name standoff origins. */
export function describeOutcome(
  scenario: Scenario,
  outcome: TurnOutcome,
  outcomes: readonly TurnOutcome[] = [],
  view: ReportView = {}
): string {
  return describeOutcomeGroup(scenario, { outcome, unitIds: unitIdsOf(outcome) }, outcomes, view);
}

/**
 * One report line for a group: what its formations did together. The report lists lines under
 * their side's heading (`screens/report/factions.ts`), so a line does not name its own side.
 */
export function describeOutcomeGroup(
  scenario: Scenario,
  group: OutcomeGroup,
  outcomes: readonly TurnOutcome[] = [],
  view: ReportView = {}
): string {
  const { outcome } = group;
  if (isSystemOutcome(outcome)) return describeSystemOutcome(outcome, { scenario, ...view });
  if (outcome.kind === "no-move") {
    return outcome.unitId === undefined
      ? t("report.noUnits", { side: factionName(scenario, outcome.factionId) })
      : t("report.held", { unit: unitName(scenario, outcome.unitId) });
  }
  if (outcome.kind === "rejected-order")
    return t("report.notCarriedOut", { reason: refusalText(scenario, outcome.refusal) });
  if (outcome.kind === "recovered") {
    return t("report.recovered", {
      territory: territoryName(scenario, outcome.territoryId),
      unit: unitName(scenario, outcome.unitId)
    });
  }
  if (outcome.kind === "battle") {
    // The battle cards carry the sides, roll, and effects; this is the one-line headline.
    const result = battleTitle(scenario, outcome);
    return outcome.site.kind === "meeting"
      ? t("report.battleOnRoad", {
          places: listNames(outcome.site.between.map((id) => territoryName(scenario, id))),
          result
        })
      : t("report.battleFor", { result, territory: territoryName(scenario, outcome.site.territoryId) });
  }
  const { order } = outcome;
  const units = listNames(group.unitIds.map((id) => unitName(scenario, id)));
  const count = group.unitIds.length;
  const path = { from: territoryName(scenario, order.from), to: territoryName(scenario, order.to), units };
  switch (outcome.kind) {
    case "successful-move":
      return t("report.moved", path);
    case "reinforcement-arrived":
      return t("report.reinforced", path);
    case "bounced-move": {
      const bounced = bounceReason(scenario, outcome.cause, { count, order, outcomes, units });
      return outcome.retreatedTo === undefined
        ? bounced
        : `${bounced} ${t("report.fellBack", { count, territory: territoryName(scenario, outcome.retreatedTo) })}`;
    }
    case "disbanded-move": {
      const lost = t("report.lostBehind", {
        captor: factionName(scenario, outcome.capturedByFactionId),
        count,
        from: path.from
      });
      return `${bounceReason(scenario, outcome.cause, { count, order, outcomes, units })} ${lost}`;
    }
    case "invalid-order":
      return t("report.impossibleOrder", { count, reason: refusalText(scenario, outcome.refusal), units });
  }
}
