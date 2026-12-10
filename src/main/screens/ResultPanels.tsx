import { type JSX, useEffect, useId, useState } from "react";
import { requireFaction } from "../engine/lookup";
import type { FactionId, ItemId, Scenario, TurnOutcome, TurnResolutionResult } from "../engine/types";
import { diplomacyWordsLoaded, loadDiplomacyWords } from "../presentation/diplomacy/treatyWords";
import { holdCount } from "../presentation/report/outcomeKeys";
import { medallionMarkup } from "../assets/outcomes/outcomeArt";
import { EconomyIcon } from "../components/economy/EconomyIcon";
import { cssVariables } from "../components/style";
import { describeOutcomeGroup, groupOutcomes, type ReportView } from "../presentation/report/describe";
import { factionName, route, unitName } from "../presentation/words/names";
import type { RevealedOrders } from "../state/selectors";
import "../i18n/en/summary";
import { t } from "../i18n";
import { useT } from "../i18n/useT";
import {
  eventCount,
  type FactionReport,
  factionReportTitle,
  outcomesByFaction
} from "../presentation/screens/report/factions";
import {
  groupMembers,
  groupOpen,
  type OutcomeGroupIcon,
  outcomeGroups,
  outcomeItem,
  outcomeSide,
  outcomeTalk
} from "../presentation/screens/report/groups";
import { SiteIcon } from "../components/SiteIcons";

/** Which territories changed hands this turn. */
/** Neutral ring for report icons, which stand for a kind of outcome rather than a faction. */
const reportRing = "hsla(29, 17%, 30%, 1)";

/** What a report reads: the turn's outcomes and the board they left (a history entry gives the board of now). */
export type ReportSource = Pick<TurnResolutionResult, "finalState" | "outcomes">;

/**
 * A compact summary by faction (the viewer's own first), each grouped by result, with
 * routine detail collapsed. Formations of one faction that took the same route with the same
 * result share one line.
 */
/** The treaty words load when a report has a treaty in it, and the report shows again once they have. */
function useDiplomacyWords(outcomes: readonly TurnOutcome[]): void {
  const [, loaded] = useState(diplomacyWordsLoaded());
  const needed = outcomes.some((outcome) => outcome.kind.startsWith("treaty-") || outcome.kind.startsWith("crisis-"));
  useEffect(() => {
    if (needed && !diplomacyWordsLoaded())
      void loadDiplomacyWords().then(() => {
        loaded(true);
      });
  }, [needed]);
}

export function OutcomeSummary({
  onOpenItem,
  onOpenSide,
  onOpenTalk,
  result,
  scenario,
  viewer
}: {
  readonly onOpenItem?: ((itemId: ItemId) => void) | undefined;
  readonly onOpenSide?: ((side: FactionId) => void) | undefined;
  readonly onOpenTalk?: ((target: string) => void) | undefined;
  readonly result: ReportSource;
  readonly scenario: Scenario;
  readonly viewer?: FactionId | undefined;
}): JSX.Element {
  const t = useT();
  useDiplomacyWords(result.outcomes);
  // The lines read the viewer's board (development) and keep other factions' numbers private.
  const view = { state: result.finalState, ...(viewer === undefined ? {} : { viewer }) };
  const holds = holdCount(scenario, result);
  return (
    <section aria-labelledby="outcomes-title" className="pane-section">
      <h3 id="outcomes-title">{t("summary.happened")}</h3>
      {outcomesByFaction(scenario, result.finalState, result.outcomes, viewer).map((entry) => (
        <FactionSection
          entry={entry}
          key={entry.factionId ?? "other"}
          onOpenItem={onOpenItem}
          onOpenSide={onOpenSide}
          onOpenTalk={onOpenTalk}
          result={result}
          scenario={scenario}
          view={view}
          viewer={viewer}
        />
      ))}
      {holds === 0 ? null : <p className="pane-hint">{t("summary.heldIdle", { count: holds })}</p>}
    </section>
  );
}

/** One faction's part of "What happened": a heading with its count, then its groups. */
function FactionSection({
  entry,
  onOpenItem,
  onOpenSide,
  onOpenTalk,
  result,
  scenario,
  view,
  viewer
}: {
  readonly entry: FactionReport;
  readonly onOpenItem: ((itemId: ItemId) => void) | undefined;
  readonly onOpenSide: ((side: FactionId) => void) | undefined;
  readonly onOpenTalk: ((target: string) => void) | undefined;
  readonly result: ReportSource;
  readonly scenario: Scenario;
  readonly view: ReportView;
  readonly viewer: FactionId | undefined;
}): JSX.Element {
  const headingId = useId();
  const color = entry.factionId === undefined ? reportRing : requireFaction(scenario, entry.factionId).color;
  return (
    <section
      aria-labelledby={headingId}
      className="faction-report"
      data-own={entry.factionId !== undefined && entry.factionId === viewer}
      style={cssVariables({ "--faction-color": color })}
    >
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
              {groupLines(scenario, outcomes, result.outcomes, view, viewer).map((line, index) => (
                <li key={`${group.label}-${String(index)}`}>
                  {line.itemId !== undefined && onOpenItem !== undefined && entry.factionId === viewer ? (
                    <ItemLink itemId={line.itemId} onOpen={onOpenItem} text={line.text} />
                  ) : line.talk !== undefined && onOpenTalk !== undefined ? (
                    <TalkLink onOpen={onOpenTalk} target={line.talk} text={line.text} />
                  ) : line.sideId !== undefined && onOpenSide !== undefined ? (
                    <SideLink onOpen={onOpenSide} sideId={line.sideId} text={line.text} />
                  ) : (
                    line.text
                  )}
                </li>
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
function groupLines(
  scenario: Scenario,
  outcomes: readonly TurnOutcome[],
  all: readonly TurnOutcome[],
  view: ReportView,
  viewer: FactionId | undefined
): readonly ReportLine[] {
  const progressed = outcomes.filter((outcome) => outcome.kind === "build-progressed");
  const rest =
    progressed.length < progressSummaryFrom
      ? outcomes
      : outcomes.filter((outcome) => outcome.kind !== "build-progressed");
  const lines = groupOutcomes(rest).map((entry): ReportLine => {
    const itemId = outcomeItem(entry.outcome);
    const sideId = outcomeSide(entry.outcome, viewer);
    const talk = outcomeTalk(scenario, entry.outcome);
    return {
      ...(itemId === undefined ? {} : { itemId }),
      ...(sideId === undefined ? {} : { sideId }),
      ...(talk === undefined ? {} : { talk }),
      text: describeOutcomeGroup(scenario, entry, all, view)
    };
  });
  if (rest === outcomes) return lines;
  const parts = progressed.map((outcome) =>
    describeOutcomeGroup(scenario, { outcome, unitIds: [] }, all, view).replace(/\.$/u, "").replace(": ", ", ")
  );
  return [...lines, { text: t("summary.buildsProgressed", { count: progressed.length, parts: parts.join("; ") }) }];
}

/** One line of a group: its words, and the Manifest item it is about, when it is about one. */
interface ReportLine {
  readonly itemId?: ItemId;
  /** The other side a treaty line is about: it opens that side's card on World's Diplomacy tab. */
  readonly sideId?: FactionId;
  /** Where a statement that did not hold opens: a conversation on World's Diplomacy tab. */
  readonly talk?: string;
  readonly text: string;
}

/** A Manifest line that opens its item on World's Manifest tab. */
function ItemLink({
  itemId,
  onOpen,
  text
}: {
  readonly itemId: ItemId;
  readonly onOpen: (itemId: ItemId) => void;
  readonly text: string;
}): JSX.Element {
  const t = useT();
  return (
    <button
      className="report-link"
      onClick={() => {
        onOpen(itemId);
      }}
      type="button"
    >
      {text}
      <span className="visually-hidden">{` ${t("summary.openItem")}`}</span>
    </button>
  );
}

/** A treaty line that opens the card of the side it is about. */
function SideLink({
  onOpen,
  sideId,
  text
}: {
  readonly onOpen: (side: FactionId) => void;
  readonly sideId: FactionId;
  readonly text: string;
}): JSX.Element {
  const t = useT();
  return (
    <button
      className="report-link"
      onClick={() => {
        onOpen(sideId);
      }}
      type="button"
    >
      {text}
      <span className="visually-hidden">{` ${t("summary.openSide")}`}</span>
    </button>
  );
}

/** A statement that did not hold, which opens the conversation it was heard in. */
function TalkLink({
  onOpen,
  target,
  text
}: {
  readonly onOpen: (target: string) => void;
  readonly target: string;
  readonly text: string;
}): JSX.Element {
  const t = useT();
  return (
    <button
      className="report-link"
      onClick={() => {
        onOpen(target);
      }}
      type="button"
    >
      {text}
      <span className="visually-hidden">{` ${t("summary.openTalk")}`}</span>
    </button>
  );
}

/** A report group's icon: H's medallion, a route-coloured dot, or a line icon. */
function GroupIcon({ icon }: { readonly icon: OutcomeGroupIcon }): JSX.Element {
  if ("medallion" in icon)
    return (
      <span
        aria-hidden="true"
        className="outcome-medallion"
        dangerouslySetInnerHTML={{ __html: medallionMarkup(icon.medallion, reportRing) }}
      />
    );
  if ("tone" in icon) return <span aria-hidden="true" className={`outcome-icon outcome-icon-${icon.tone}`} />;
  return (
    <span aria-hidden="true" className="outcome-line-icon">
      {"site" in icon ? <SiteIcon kind={icon.site} /> : <EconomyIcon name={icon.economy} />}
    </span>
  );
}

/** Progress against the thresholds, stated plainly. */
/** One line per revealed order, grouped by faction. */
export function RevealedOrdersPanel({
  revealed,
  scenario
}: {
  readonly revealed: readonly RevealedOrders[];
  readonly scenario: Scenario;
}): JSX.Element {
  const t = useT();
  return (
    <section aria-labelledby="revealed-title" className="pane-section">
      <h3 id="revealed-title">{t("summary.revealed")}</h3>
      {revealed.map((entry) => (
        <details className="revealed-group" key={entry.factionId}>
          <summary>
            {t("summary.revealedSide", { count: entry.orders.length, side: factionName(scenario, entry.factionId) })}
          </summary>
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
