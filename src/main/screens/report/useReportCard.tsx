import { type JSX, type ReactNode, useId, useMemo, useState } from "react";
import { requireFaction } from "../../engine/lookup";
import type { ControlChange, FactionId, GameState, Scenario, TerritoryId, TurnOutcome } from "../../engine/types";
import { formatList } from "../../i18n";
import "../../i18n/en/summary";
import { useT } from "../../i18n/useT";
import { cssVariables } from "../../components/style";
import { decisiveBattle } from "../../presentation/battle";
import { battleSummary, placeName } from "../../presentation/battleText";
import { battleTitle } from "../../presentation/grades";
import { factionName, territoryName } from "../../presentation/text";
import { battlesWorstFirst, menLostIn, reportHeadline, sideScores } from "../../presentation/turnSummary";
import { OutcomeSummary, type ReportSource } from "../ResultPanels";
import type { CardContent } from "../shell/CardHost";
import { BattleCard, kindLabels, placesOf } from "./BattleCard";
import { factionReportTitle } from "./factions";
import { battleKeysAt, eventsBySideAt } from "./focus";

export interface ReportCardOptions {
  /** The turn's control changes, when the screen has them (the results screen). */
  readonly controlChanges?: readonly ControlChange[];
  /** Sections after the battles and what happened: the conditions and the treasury. */
  readonly extra?: ReactNode;
  /** Also called when the player goes back from a battle card to the report. */
  readonly onBack?: () => void;
  /** A place chosen on the map; without a battle there, the card tells what happened there. */
  readonly focusedTerritoryId?: TerritoryId | undefined;
  /** Above everything: the result of a finished game. */
  readonly lead?: ReactNode;
  /** The turn's outcomes and the board they left; undefined before the first turn is over. */
  readonly result: ReportSource | undefined;
  readonly scenario: Scenario;
  /** The board the scores are read from. */
  readonly scoreState: GameState;
  /** The game's seed, which picks each battle's flavor line so replays read the same. */
  readonly seed: number;
  readonly title: string;
  readonly viewer: FactionId | undefined;
}

export interface ReportCard {
  readonly card: CardContent;
  /** Back to the report from a battle card. */
  readonly closeBattle: () => void;
  /** Opens the worst battle fought at a place; false when none was. */
  readonly openBattleAt: (territoryId: TerritoryId) => boolean;
}

/**
 * U-23: the Report card. A headline of what changed for the player, every side's score, the
 * battles worst first (each opens its battle card, and Next battle walks on through them), then
 * what happened, side by side. The results screen and last turn's report are the same card.
 */
export function useReportCard(options: ReportCardOptions): ReportCard {
  const { result, scenario, title, viewer } = options;
  const t = useT();
  const outcomes = result?.outcomes;
  const battles = useMemo(() => (outcomes === undefined ? [] : battlesWorstFirst(outcomes, viewer)), [outcomes, viewer]);
  // The battle open, for this turn's outcomes only: a new turn starts on the report.
  const [open, setOpen] = useState<{ readonly key: string; readonly outcomes: readonly TurnOutcome[] } | undefined>(undefined);
  const openKey = open !== undefined && open.outcomes === outcomes ? open.key : undefined;
  const position = battles.findIndex((group) => group.key === openKey);
  const show = (index: number): void => {
    const group = battles[index];
    if (group !== undefined && outcomes !== undefined) setOpen({ key: group.key, outcomes });
  };
  const closeBattle = (): void => { setOpen(undefined); };
  const openBattleAt = (territoryId: TerritoryId): boolean => {
    const keys = battleKeysAt(battles, territoryId);
    const index = battles.findIndex((group) => keys.includes(group.key));
    if (index < 0) {
      setOpen(undefined);
      return false;
    }
    show(index);
    return true;
  };
  const group = battles[position];
  if (group !== undefined && result !== undefined) {
    const lead = decisiveBattle(group);
    return {
      card: {
        back: { label: title, onBack: () => { closeBattle(); options.onBack?.(); } },
        body: (
          <>
            <p className="report-battle-of">{t("summary.battleOf", { count: battles.length, index: position + 1 })}</p>
            <BattleCard finalState={result.finalState} fixed focused={false} group={group} onToggle={() => undefined} open reveal={false} scenario={scenario} seed={options.seed} />
          </>
        ),
        ...(position + 1 < battles.length
          ? { footer: <button className="primary-action report-next" onClick={() => { show(position + 1); }} type="button">{t("summary.nextBattle")}</button> }
          : {}),
        title: `${kindLabels[group.kind]} ${placeName(scenario, lead.battle)}`
      },
      closeBattle,
      openBattleAt
    };
  }
  return {
    card: { body: <ReportBody battles={battles} onBattle={show} options={options} />, title },
    closeBattle,
    openBattleAt
  };
}

function ReportBody({ battles, onBattle, options }: { readonly battles: ReturnType<typeof battlesWorstFirst>; readonly onBattle: (index: number) => void; readonly options: ReportCardOptions }): JSX.Element {
  const { controlChanges, extra, focusedTerritoryId, lead, result, scenario, scoreState, viewer } = options;
  const t = useT();
  const battlesId = useId();
  if (result === undefined) {
    return (
      <>
        <p className="pane-hint">{t("summary.firstTurn")}</p>
        <Scores scenario={scenario} state={scoreState} viewer={viewer} />
      </>
    );
  }
  return (
    <>
      {lead}
      {viewer === undefined ? null : <Headline controlChanges={controlChanges} outcomes={result.outcomes} scenario={scenario} viewer={viewer} />}
      {focusedTerritoryId === undefined || battleKeysAt(battles, focusedTerritoryId).length > 0 ? null : (
        <PlaceNote result={result} scenario={scenario} territoryId={focusedTerritoryId} viewer={viewer} />
      )}
      <Scores scenario={scenario} state={scoreState} viewer={viewer} />
      <section aria-labelledby={battlesId} className="pane-section report-battles">
        <h3 id={battlesId}>{t("summary.battles")}</h3>
        {battles.length === 0 ? <p className="pane-hint">{t("summary.noBattles")}</p> : <p className="battle-summary">{battleSummary(battles)}</p>}
        {battles.length === 0 ? null : (
          <ol className="report-battle-list">
            {battles.map((group, index) => {
              const decisive = decisiveBattle(group).battle;
              return (
                <li key={group.key}>
                  <button className="report-battle" data-battle={group.key} data-places={placesOf(group).join(" ")} onClick={() => { onBattle(index); }} type="button">
                    <span className="report-battle-place">{`${kindLabels[group.kind]} ${placeName(scenario, decisive)}`}</span>
                    <span className="report-battle-result">{battleTitle(scenario, decisive)}</span>
                    {viewer === undefined ? null : <span className="report-battle-loss">{t("summary.battleLoss", { men: menLostIn(group, viewer) })}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <OutcomeSummary result={result} scenario={scenario} viewer={viewer} />
      {extra}
    </>
  );
}

/** What changed for the player: places taken and lost, and men lost in battle. */
function Headline({ controlChanges, outcomes, scenario, viewer }: { readonly controlChanges: readonly ControlChange[] | undefined; readonly outcomes: readonly TurnOutcome[]; readonly scenario: Scenario; readonly viewer: FactionId }): JSX.Element {
  const t = useT();
  const { lost, menLost, won } = reportHeadline(outcomes, viewer, controlChanges);
  const names = (ids: readonly TerritoryId[]): string => formatList(ids.map((id) => territoryName(scenario, id)));
  return (
    <section className="pane-section report-headline">
      {won.length > 0 ? <p className="report-won">{t("summary.won", { places: names(won) })}</p> : null}
      {lost.length > 0 ? <p className="report-lost">{t("summary.lost", { places: names(lost) })}</p> : null}
      {won.length === 0 && lost.length === 0 ? <p>{t("summary.quiet")}</p> : null}
      <p>{t("summary.men", { men: menLost })}</p>
    </section>
  );
}

/** Every side's score toward victory, the player's first: a long list scrolls with the card. The top bar's Sides card shows it too. */
export function Scores({ scenario, state, viewer }: { readonly scenario: Scenario; readonly state: GameState; readonly viewer: FactionId | undefined }): JSX.Element {
  const t = useT();
  const id = useId();
  return (
    <section aria-labelledby={id} className="pane-section report-scores">
      <h3 id={id}>{t("summary.score")}</h3>
      {/* Twenty-two sides in Europe: the list scrolls in place, so the battles stay near. */}
      <ol aria-labelledby={id} className="score-list" tabIndex={0}>
        {sideScores(scenario, state, viewer).map((score) => {
          const name = factionName(scenario, score.factionId);
          return (
            <li data-own={score.factionId === viewer} key={score.factionId} style={cssVariables({ "--faction-color": requireFaction(scenario, score.factionId).color })}>
              <span className="score-side">{score.factionId === viewer ? t("summary.scoreYou", { side: name }) : name}</span>
              <span className="score-line">
                {t("summary.scoreLine", { cities: score.cities.held, neededCities: score.cities.needed, neededTerritories: score.territories.needed, territories: score.territories.held })}
              </span>
              <meter aria-hidden="true" max={score.territories.needed} min={0} value={Math.min(score.territories.held, score.territories.needed)} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** A place without a battle: what happened there, each side's lines under its own heading. */
function PlaceNote({ result, scenario, territoryId, viewer }: { readonly result: ReportSource; readonly scenario: Scenario; readonly territoryId: TerritoryId; readonly viewer: FactionId | undefined }): JSX.Element {
  const t = useT();
  const place = territoryName(scenario, territoryId);
  const sides = eventsBySideAt(scenario, result, territoryId, viewer);
  return (
    <div className="focus-status" role="status">
    <section aria-label={t("summary.at", { place })} className="pane-section focus-note">
      <h3>{place}</h3>
      {sides.length === 0 ? <p className="pane-hint">{t("summary.nothingAt", { place })}</p> : sides.map((side) => (
        <div className="focus-side" key={side.factionId ?? "other"}>
          <h4>{factionReportTitle(scenario, side.factionId, viewer)}</h4>
          <ul>{side.lines.map((line, index) => <li key={`${String(index)}:${line}`}>{line}</li>)}</ul>
        </div>
      ))}
    </section>
    </div>
  );
}
