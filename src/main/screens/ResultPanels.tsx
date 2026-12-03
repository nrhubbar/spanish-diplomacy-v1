import { type JSX, useId } from "react";
import { requireFaction } from "../engine/lookup";
import type { FactionId, Scenario, TurnOutcome, TurnResolutionResult } from "../engine/types";
import { holdCount } from "../presentation/outcomes";
import { medallionMarkup } from "../assets/outcomes/outcomeArt";
import { EconomyIcon } from "../components/economy/EconomyIcon";
import { cssVariables } from "../components/style";
import { describeOutcomeGroup, groupOutcomes, type ReportView } from "../presentation/reportText";
import { factionName, route, unitName } from "../presentation/text";
import type { RevealedOrders } from "../state/selectors";
import "../i18n/en/summary";
import { useT } from "../i18n/useT";
import { eventCount, type FactionReport, factionReportTitle, outcomesByFaction } from "./report/factions";
import { groupMembers, groupOpen, type OutcomeGroupIcon, outcomeGroups } from "./report/groups";
import { SiteIcon } from "../components/SiteIcons";

/** U5: which territories changed hands this turn. */
/** Neutral ring for report icons, which stand for a kind of outcome rather than a faction. */
const reportRing = "hsla(29, 17%, 30%, 1)";

/** What a report reads: the turn's outcomes and the board they left (a history entry gives the board of now). */
export type ReportSource = Pick<TurnResolutionResult, "finalState" | "outcomes">;

/**
 * U2, U10: a compact summary by faction (the viewer's own first), each grouped by result, with
 * routine detail collapsed. Formations of one faction that took the same route with the same
 * result share one line.
 */
export function OutcomeSummary({ result, scenario, viewer }: { readonly result: ReportSource; readonly scenario: Scenario; readonly viewer?: FactionId | undefined }): JSX.Element {
  const t = useT();
  // The Milestone 3 lines read the viewer's board (development) and keep other factions' numbers private.
  const view = { state: result.finalState, ...(viewer === undefined ? {} : { viewer }) };
  const holds = holdCount(scenario, result);
  return (
    <section aria-labelledby="outcomes-title" className="pane-section">
      <h3 id="outcomes-title">{t("summary.happened")}</h3>
      {outcomesByFaction(scenario, result.finalState, result.outcomes, viewer).map((entry) => (
        <FactionSection entry={entry} key={entry.factionId ?? "other"} result={result} scenario={scenario} view={view} viewer={viewer} />
      ))}
      {holds === 0 ? null : <p className="pane-hint">{t("summary.heldIdle", { count: holds })}</p>}
    </section>
  );
}

/** One faction's part of "What happened": a heading with its count, then its groups. */
function FactionSection({ entry, result, scenario, view, viewer }: { readonly entry: FactionReport; readonly result: ReportSource; readonly scenario: Scenario; readonly view: ReportView; readonly viewer: FactionId | undefined }): JSX.Element {
  const headingId = useId();
  const color = entry.factionId === undefined ? reportRing : requireFaction(scenario, entry.factionId).color;
  return (
    <section aria-labelledby={headingId} className="faction-report" data-own={entry.factionId !== undefined && entry.factionId === viewer} style={cssVariables({ "--faction-color": color })}>
      <h4 className="faction-report-title" id={headingId}>
        <span aria-hidden="true" className="faction-report-swatch" />
        {factionReportTitle(scenario, entry.factionId, viewer)}
        <span className="faction-report-count">{eventCount(entry.outcomes.length)}</span>
      </h4>
      {outcomeGroups.map((group) => {
        const outcomes = groupMembers(group, entry.outcomes);
        if (outcomes.length === 0) return null;
        return (
          <details className="outcome-group" key={group.label} open={groupOpen(group, outcomes)}>
            <summary>
              <GroupIcon icon={group.icon} />
              {`${group.label} (${String(outcomes.length)})`}
            </summary>
            <ul>
              {groupLines(scenario, outcomes, result.outcomes, view).map((line, index) => (
                <li key={`${group.label}-${String(index)}`}>{line}</li>
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

/** Builds still under way are summed into one line once there are this many. */
const progressSummaryFrom = 3;

/**
 * A group's lines in the report's words. Routine build progress is summed into one line
 * ("3 builds progressed: Farms at Girona, 1 of 3 turns; ...") so a long queue does not bury the
 * finished and lost builds above it.
 */
function groupLines(scenario: Scenario, outcomes: readonly TurnOutcome[], all: readonly TurnOutcome[], view: ReportView): readonly string[] {
  const progressed = outcomes.filter((outcome) => outcome.kind === "build-progressed");
  const rest = progressed.length < progressSummaryFrom ? outcomes : outcomes.filter((outcome) => outcome.kind !== "build-progressed");
  const lines = groupOutcomes(rest).map((entry) => describeOutcomeGroup(scenario, entry, all, view));
  if (rest === outcomes) return lines;
  const parts = progressed.map((outcome) => describeOutcomeGroup(scenario, { outcome, unitIds: [] }, all, view).replace(/\.$/u, "").replace(": ", ", "));
  return [...lines, `${String(progressed.length)} builds progressed: ${parts.join("; ")}.`];
}

/** A report group's icon (X8): H's medallion, a route-coloured dot, or a line icon. */
function GroupIcon({ icon }: { readonly icon: OutcomeGroupIcon }): JSX.Element {
  if ("medallion" in icon) return <span aria-hidden="true" className="outcome-medallion" dangerouslySetInnerHTML={{ __html: medallionMarkup(icon.medallion, reportRing) }} />;
  if ("tone" in icon) return <span aria-hidden="true" className={`outcome-icon outcome-icon-${icon.tone}`} />;
  return <span aria-hidden="true" className="outcome-line-icon">{"site" in icon ? <SiteIcon kind={icon.site} /> : <EconomyIcon name={icon.economy} />}</span>;
}

/** U4: progress against the thresholds, stated plainly. */
/** U1: one line per revealed order, grouped by faction. */
export function RevealedOrdersPanel({ revealed, scenario }: { readonly revealed: readonly RevealedOrders[]; readonly scenario: Scenario }): JSX.Element {
  const t = useT();
  return (
    <section aria-labelledby="revealed-title" className="pane-section">
      <h3 id="revealed-title">{t("summary.revealed")}</h3>
      {revealed.map((entry) => (
        <details className="revealed-group" key={entry.factionId}>
          <summary>{t("summary.revealedSide", { count: entry.orders.length, side: factionName(scenario, entry.factionId) })}</summary>
          {entry.orders.length === 0 ? null : (
            <ul className="order-list">
              {entry.orders.map((order) => (
                <li key={order.unitId}>
                  <span>
                    <span className="order-unit">{unitName(scenario, order.unitId)}</span>
                    <span className="order-route">{route(scenario, order)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
    </section>
  );
}
