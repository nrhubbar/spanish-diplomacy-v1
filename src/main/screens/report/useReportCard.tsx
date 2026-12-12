import { type JSX, type ReactNode, useId, useMemo, useState } from "react";
import { requireFaction } from "../../engine/lookup";
import type {
  ControlChange,
  FactionId,
  GameState,
  ItemId,
  Scenario,
  TerritoryId,
  TurnOutcome
} from "../../engine/types";
import { formatList } from "../../i18n";
import "../../i18n/en/summary";
import { useT } from "../../i18n/useT";
import { cssVariables } from "../../components/style";
import { Fold } from "../../components/Fold";
import { battleMark } from "../../presentation/battle/mark";
import { battleSummary } from "../../presentation/battle/text";
import { goalSentence } from "../../presentation/turn/goals";
import { factionName, territoryName } from "../../presentation/words/names";
import { battlesWorstFirst, menLostIn, reportHeadline, sideScores } from "../../presentation/report/summary";
import { OutcomeSummary, type ReportSource } from "../ResultPanels";
import type { CardContent } from "../shell/CardHost";
import { BattleCard, StoryCard } from "./BattleCard";
import { PlayedBy } from "./PlayedBy";
import { factionReportTitle } from "../../presentation/screens/report/factions";
import { battleKeysAt, eventsBySideAt, storyKeysAt } from "../../presentation/screens/report/focus";
import { crisesAt, storiesWithoutBattle, storyOfGroup } from "../../presentation/screens/report/stories";

export interface ReportCardOptions {
  /** The turn's control changes, when the screen has them (the results screen). */
  readonly controlChanges?: readonly ControlChange[];
  /** Sections after the battles and what happened: the conditions and the treasury. */
  readonly extra?: ReactNode;
  /** A place chosen on the map; without a battle there, the card tells what happened there. */
  readonly focusedTerritoryId?: TerritoryId | undefined;
  /** Above everything: the result of a finished game. */
  readonly lead?: ReactNode;
  /** Opens a Manifest item from a line of the report (World, on Manifest, with the item open). */
  readonly onOpenItem?: ((itemId: ItemId) => void) | undefined;
  /** A treaty line opens the card of the other side in it. */
  readonly onOpenSide?: ((factionId: FactionId) => void) | undefined;
  /** A statement that did not hold opens the conversation it was heard in: "table", a pair's id, or "groups". */
  readonly onOpenTalk?: ((target: string) => void) | undefined;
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
  /** Folds every battle shut again. */
  readonly closeBattle: () => void;
  /** Folds shut the battles fought at a place, leaving the others as they are. */
  readonly closeBattleAt: (territoryId: TerritoryId) => void;
  /** Opens the worst battle fought at a place and brings it into view; false when none was. */
  readonly openBattleAt: (territoryId: TerritoryId) => boolean;
}

/** The battles open, for this turn's outcomes only (a new turn starts with all shut), and the one to bring into view. */
interface OpenBattles {
  readonly keys: ReadonlySet<string>;
  readonly outcomes: readonly TurnOutcome[] | undefined;
  /** The battle to bring into view, and how many times one has been asked for, so asking again scrolls again. */
  readonly reveal?: { readonly count: number; readonly key: string };
}

/**
 * The Report card. A headline of what changed for the player, every
 * side's score folded shut, the battles worst first, each a row that folds open onto its battle
 * card, then what happened, side by side. The results screen and last turn's report are the
 * same card.
 */
export function useReportCard(options: ReportCardOptions): ReportCard {
  const { result, title, viewer } = options;
  const outcomes = result?.outcomes;
  const battles = useMemo(
    () => (outcomes === undefined ? [] : battlesWorstFirst(outcomes, viewer)),
    [outcomes, viewer]
  );
  // Battles with several sides that rolled nothing (a walk into an empty place) have a card of their own.
  const storyOnly = useMemo(
    () => (outcomes === undefined ? [] : storiesWithoutBattle(outcomes, battles)),
    [battles, outcomes]
  );
  const [opened, setOpened] = useState<OpenBattles>({ keys: new Set(), outcomes });
  const shown: OpenBattles = opened.outcomes === outcomes ? opened : { keys: new Set(), outcomes };
  const toggle = (key: string, open: boolean): void => {
    if (shown.keys.has(key) === open) return;
    const keys = new Set(shown.keys);
    if (open) keys.add(key);
    else keys.delete(key);
    setOpened({ keys, outcomes });
  };
  const closeBattle = (): void => {
    setOpened({ keys: new Set(), outcomes });
  };
  const openBattleAt = (territoryId: TerritoryId): boolean => {
    const keys = [...battleKeysAt(battles, territoryId), ...storyKeysAt(storyOnly, territoryId)];
    const key = battles.find((each) => keys.includes(each.key))?.key ?? keys[0];
    if (key === undefined) return false;
    setOpened({
      keys: new Set([...shown.keys, key]),
      outcomes,
      reveal: { count: (shown.reveal?.count ?? 0) + 1, key }
    });
    return true;
  };
  const closeBattleAt = (territoryId: TerritoryId): void => {
    const at = new Set([...battleKeysAt(battles, territoryId), ...storyKeysAt(storyOnly, territoryId)]);
    setOpened({ keys: new Set([...shown.keys].filter((key) => !at.has(key))), outcomes });
  };
  return {
    card: {
      body: <ReportBody battles={battles} onToggle={toggle} open={shown} options={options} storyOnly={storyOnly} />,
      full: true,
      tall: true,
      title
    },
    closeBattle,
    closeBattleAt,
    openBattleAt
  };
}

interface ReportBodyProps {
  readonly battles: ReturnType<typeof battlesWorstFirst>;
  readonly onToggle: (key: string, open: boolean) => void;
  readonly open: OpenBattles;
  readonly options: ReportCardOptions;
  readonly storyOnly: ReturnType<typeof storiesWithoutBattle>;
}

function ReportBody({ battles, onToggle, open, options, storyOnly }: ReportBodyProps): JSX.Element {
  const { controlChanges, extra, focusedTerritoryId, lead, result, scenario, scoreState, seed, viewer } = options;
  const t = useT();
  const battlesId = useId();
  if (result === undefined) {
    return (
      <>
        <p className="pane-hint">{t("summary.firstTurn")}</p>
        <ScoreFold scenario={scenario} state={scoreState} viewer={viewer} />
      </>
    );
  }
  const focusedKeys =
    focusedTerritoryId === undefined
      ? []
      : [...battleKeysAt(battles, focusedTerritoryId), ...storyKeysAt(storyOnly, focusedTerritoryId)];
  return (
    <>
      {lead}
      {viewer === undefined ? null : (
        <Headline controlChanges={controlChanges} outcomes={result.outcomes} scenario={scenario} viewer={viewer} />
      )}
      <PlayedBy scenario={scenario} />
      {focusedTerritoryId === undefined || focusedKeys.length > 0 ? null : (
        <PlaceNote result={result} scenario={scenario} territoryId={focusedTerritoryId} viewer={viewer} />
      )}
      <ScoreFold scenario={scenario} state={scoreState} viewer={viewer} />
      <section aria-labelledby={battlesId} className="pane-section report-battles">
        <h3 id={battlesId}>{t("summary.battles")}</h3>
        {battles.length === 0 ? (
          <p className="pane-hint">{t("summary.noBattles")}</p>
        ) : (
          <p className="battle-summary">{battleSummary(battles)}</p>
        )}
        {battles.length + storyOnly.length === 0 ? null : (
          <ol aria-labelledby={battlesId} className="report-battle-list">
            {battles.map((group) => (
              <li key={group.key}>
                <BattleCard
                  finalState={result.finalState}
                  focused={focusedKeys.includes(group.key)}
                  group={group}
                  {...(viewer === undefined
                    ? {}
                    : { loss: t("summary.battleLoss", { men: menLostIn(group, viewer) }) })}
                  mark={battleMark(scenario, group, result.finalState, viewer)}
                  onToggle={(isOpen) => {
                    onToggle(group.key, isOpen);
                  }}
                  open={open.keys.has(group.key)}
                  {...(open.reveal?.key === group.key ? { reveal: open.reveal.count } : {})}
                  scenario={scenario}
                  seed={seed}
                  {...storyProps(result.outcomes, group, viewer)}
                />
              </li>
            ))}
            {storyOnly.map(({ key, story }) => (
              <li key={key}>
                <StoryCard
                  crises={crisesAt(result.outcomes, story)}
                  focused={focusedKeys.includes(key)}
                  keyOf={key}
                  onToggle={(isOpen) => {
                    onToggle(key, isOpen);
                  }}
                  open={open.keys.has(key)}
                  {...(open.reveal?.key === key ? { reveal: open.reveal.count } : {})}
                  scenario={scenario}
                  story={story}
                  viewer={viewer}
                />
              </li>
            ))}
          </ol>
        )}
      </section>
      <OutcomeSummary
        onOpenItem={options.onOpenItem}
        onOpenSide={options.onOpenSide}
        onOpenTalk={options.onOpenTalk}
        result={result}
        scenario={scenario}
        viewer={viewer}
      />
      {extra}
    </>
  );
}

/** The score, folded shut: the battles come first. */
function ScoreFold({
  scenario,
  state,
  viewer
}: {
  readonly scenario: Scenario;
  readonly state: GameState;
  readonly viewer: FactionId | undefined;
}): JSX.Element {
  const t = useT();
  return (
    <Fold section="score" title={t("summary.score")}>
      <ScoreList label={t("summary.score")} scenario={scenario} state={state} viewer={viewer} />
    </Fold>
  );
}

/** What changed for the player: places taken and lost, and men lost in battle. */
function Headline({
  controlChanges,
  outcomes,
  scenario,
  viewer
}: {
  readonly controlChanges: readonly ControlChange[] | undefined;
  readonly outcomes: readonly TurnOutcome[];
  readonly scenario: Scenario;
  readonly viewer: FactionId;
}): JSX.Element {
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

/** Every side's score toward victory, the player's first: a long list scrolls in place. */
function ScoreList({
  label,
  scenario,
  state,
  viewer
}: {
  readonly label: string;
  readonly scenario: Scenario;
  readonly state: GameState;
  readonly viewer: FactionId | undefined;
}): JSX.Element {
  const t = useT();
  return (
    // Twenty-two sides in Europe: the list scrolls in place, so the battles stay near.
    <ol aria-label={label} className="score-list" tabIndex={0}>
      {sideScores(scenario, state, viewer).map((score) => {
        const name = factionName(scenario, score.factionId);
        return (
          <li
            data-own={score.factionId === viewer}
            key={score.factionId}
            style={cssVariables({ "--faction-color": requireFaction(scenario, score.factionId).color })}
          >
            <span className="score-side">
              {score.factionId === viewer ? t("summary.scoreYou", { side: name }) : name}
            </span>
            <span className="score-goal">{goalSentence(scenario, score.factionId)}</span>
            <span className="score-line">
              {score.goal === undefined
                ? t("summary.scoreLine", {
                    cities: score.cities.held,
                    neededCities: score.cities.needed,
                    neededTerritories: score.territories.needed,
                    territories: score.territories.held
                  })
                : t("summary.scoreGoalLine", {
                    cities: score.cities.held,
                    held: score.goal.held,
                    of: score.goal.of,
                    territories: score.territories.held
                  })}
            </span>
            {score.goal === undefined ? (
              <meter
                aria-hidden="true"
                max={score.territories.needed}
                min={0}
                value={Math.min(score.territories.held, score.territories.needed)}
              />
            ) : (
              <meter aria-hidden="true" max={score.goal.of} min={0} value={score.goal.held} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Every side's score under its heading: the top bar's Sides card. */
export function Scores({
  scenario,
  state,
  viewer
}: {
  readonly scenario: Scenario;
  readonly state: GameState;
  readonly viewer: FactionId | undefined;
}): JSX.Element {
  const t = useT();
  const id = useId();
  return (
    <section aria-labelledby={id} className="pane-section report-scores">
      <h3 id={id}>{t("summary.score")}</h3>
      <ScoreList label={t("summary.score")} scenario={scenario} state={state} viewer={viewer} />
    </section>
  );
}

/** A place without a battle: what happened there, each side's lines under its own heading. */
function PlaceNote({
  result,
  scenario,
  territoryId,
  viewer
}: {
  readonly result: ReportSource;
  readonly scenario: Scenario;
  readonly territoryId: TerritoryId;
  readonly viewer: FactionId | undefined;
}): JSX.Element {
  const t = useT();
  const place = territoryName(scenario, territoryId);
  const sides = eventsBySideAt(scenario, result, territoryId, viewer);
  return (
    <div className="focus-status" role="status">
      <section aria-label={t("summary.at", { place })} className="pane-section focus-note">
        <h3>{place}</h3>
        {sides.length === 0 ? (
          <p className="pane-hint">{t("summary.nothingAt", { place })}</p>
        ) : (
          sides.map((side) => (
            <div className="focus-side" key={side.factionId ?? "other"}>
              <h4>{factionReportTitle(scenario, side.factionId, viewer)}</h4>
              <ul>
                {side.lines.map((line, index) => (
                  <li key={`${String(index)}:${line}`}>{line}</li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

/** The story a battle card tells, with the viewer whose side comes first, when it is a battle with several sides. */
function storyProps(
  outcomes: readonly TurnOutcome[],
  group: Parameters<typeof storyOfGroup>[1],
  viewer: FactionId | undefined
): {
  readonly crises?: ReturnType<typeof crisesAt>;
  readonly story?: NonNullable<ReturnType<typeof storyOfGroup>>;
  readonly viewer?: FactionId;
} {
  const story = storyOfGroup(outcomes, group);
  return story === undefined
    ? {}
    : { crises: crisesAt(outcomes, story), story, ...(viewer === undefined ? {} : { viewer }) };
}
