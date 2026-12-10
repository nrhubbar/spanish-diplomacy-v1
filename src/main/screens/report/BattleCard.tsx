import { Fragment, type JSX, useEffect, useRef } from "react";
import type { BattleStoryOutcome, Crisis, FactionId, GameState, Scenario } from "../../engine/types";
import { RoleBadge } from "../../components/RoleBadge";
import { type BattleGroup, type BattleKind, decisiveBattle, sideFactions } from "../../presentation/battle/battles";
import { factionName, listNames, territoryName } from "../../presentation/words/names";
import { glyphs } from "../../presentation/words/glyphs";
import { cardFlavor, flavorSeed, occupationLine, placeName } from "../../presentation/battle/text";
import { emblemMarkup } from "../../assets/outcomes/outcomeArt";
import { type BattleMark, markArt } from "../../presentation/battle/mark";
import { battleTitle, resultKeyOf } from "../../presentation/battle/grades";
import type { MessageKey } from "../../i18n";
import "../../i18n/en/summary";
import { useT } from "../../i18n/useT";
import { BattleAir } from "./BattleAir";
import { BattleEngagement } from "./BattleEngagement";
import { BattleRule } from "./BattleRule";
import { BattleStory } from "./BattleStory";
import { revealInPane } from "../../presentation/screens/report/focus";

interface BattleCardProps {
  readonly finalState: GameState;
  /** The card is about the place the player focused on the map. */
  readonly focused: boolean;
  readonly group: BattleGroup;
  /** "You lost 120 men", when the report has a reader. */
  readonly loss?: string;
  /** What the battle came to: its row's icon and word. */
  readonly mark: BattleMark;
  /** Controlled, so focusing a place can open a collapsed card. */
  readonly open: boolean;
  readonly onToggle: (open: boolean) => void;
  /** Scrolls the card into the pane's view each time this changes: the battle of a place focused on the map. */
  readonly reveal?: number;
  readonly scenario: Scenario;
  readonly seed: number;
  /** A battle with several sides is told as a story, the viewer's side first. */
  readonly story?: BattleStoryOutcome;
  readonly crises?: readonly Crisis[];
  readonly viewer?: FactionId | undefined;
}

/** The line above a battle: its kind, and the place. */
const kickerWords: Readonly<Record<BattleKind, MessageKey>> = {
  assault: "summary.kicker.assault",
  entry: "summary.kicker.entry",
  meeting: "summary.kicker.meeting",
  standing: "summary.kicker.standing"
};

export const markWords: Readonly<Record<BattleMark, MessageKey>> = {
  destroyed: "summary.mark.destroyed",
  held: "summary.mark.held",
  "left-empty": "summary.mark.leftEmpty",
  "no-winner": "summary.mark.noWinner",
  "road-won": "summary.mark.roadWon",
  "still-fighting": "summary.mark.stillFighting",
  taken: "summary.mark.taken",
  "thrown-back": "summary.mark.thrownBack"
};

/**
 * One fought-over place, a row of the Report that folds open. The summary
 * row draws what it came to (taken, held, thrown back, still fighting...), names the place, the
 * word and the result, and the men the reader lost; it opens onto who holds it now, each attack's
 * sides, roll and effects, and the rule note when one applies. The body is built only while open.
 */
export function BattleCard({
  finalState,
  focused,
  group,
  loss,
  mark,
  onToggle,
  open,
  reveal,
  scenario,
  seed,
  story,
  crises,
  viewer
}: BattleCardProps): JSX.Element {
  const t = useT();
  const card = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (reveal !== undefined && card.current !== null) revealInPane(card.current);
  }, [reveal]);
  const lead = decisiveBattle(group);
  const result = resultKeyOf(scenario, lead.battle);
  const several = group.battles.length > 1;
  const names = (factionIds: readonly FactionId[]): string =>
    listNames(factionIds.map((id) => factionName(scenario, id)));
  const line = cardFlavor(scenario, lead.battle, flavorSeed(seed, finalState.turnNumber, lead.index));
  const heading = (
    <>
      <span
        aria-hidden="true"
        className="battle-emblem"
        dangerouslySetInnerHTML={{ __html: emblemMarkup(markArt[mark]) }}
      />
      <span className="battle-card-heading">
        <span className="battle-kicker">{t(kickerWords[group.kind], { place: placeName(scenario, lead.battle) })}</span>
        <span className="battle-title">
          <span className="battle-mark">{t(markWords[mark])}</span>
          {` ${glyphs.dot} ${battleTitle(scenario, lead.battle)}`}
        </span>
        {/* Who attacked, who defended. */}
        <span className="battle-roles">
          <span className="battle-role">
            <RoleBadge role="attacker" />
            {names(attackersOf(group))}
          </span>
          <span className="battle-role">
            <RoleBadge role="defender" />
            {names(sideFactions(lead.battle.defender))}
          </span>
        </span>
        {loss === undefined ? null : <span className="battle-loss">{loss}</span>}
      </span>
    </>
  );
  const engagements = group.battles.map((entry) => (
    <Fragment key={entry.index}>
      {entry.air === undefined ? null : <BattleAir air={entry.air} scenario={scenario} />}
      <BattleEngagement battle={entry.battle} labelled={several} scenario={scenario} />
    </Fragment>
  ));
  const body =
    story === undefined ? (
      <div className="battle-card-body">
        <p className="battle-occupation">{occupationLine(scenario, lead.battle)}</p>
        <p className="battle-flavor">{line}</p>
        {engagements}
        <BattleRule finalState={finalState} group={group} scenario={scenario} />
      </div>
    ) : (
      <div className="battle-card-body">
        <BattleStory {...(crises === undefined ? {} : { crises })} scenario={scenario} story={story} viewer={viewer}>
          {engagements}
        </BattleStory>
      </div>
    );
  return (
    <details
      className="battle-card"
      data-battle={group.key}
      data-battle-kind={group.kind}
      data-focused={focused}
      data-mark={mark}
      data-places={placesOf(group).join(" ")}
      data-result={result}
      data-sides={story === undefined ? (several ? group.battles.length + 1 : 2) : story.sides.length}
      // Read the element, not a flipped flag: the event also fires when React sets `open`.
      onToggle={(event) => {
        onToggle(event.currentTarget.open);
      }}
      open={open}
      ref={card}
    >
      <summary className="battle-card-summary">{heading}</summary>
      {open ? body : null}
    </details>
  );
}

/** Every side that attacked in a group's battles, the decisive battle's first. */
export function attackersOf(group: BattleGroup): readonly FactionId[] {
  const lead = decisiveBattle(group).battle;
  return [
    ...new Set([lead, ...group.battles.map((entry) => entry.battle)].flatMap((battle) => sideFactions(battle.attacker)))
  ];
}

/** The territories a card is about, for focusing from the map: its territory, or both ends of a road. */
export function placesOf(group: BattleGroup): readonly string[] {
  const site = group.battles[0]?.battle.site;
  if (site === undefined) return [];
  return site.kind === "meeting" ? site.between : [site.territoryId];
}

interface StoryCardProps {
  readonly crises?: readonly Crisis[];
  readonly focused: boolean;
  readonly keyOf: string;
  readonly onToggle: (open: boolean) => void;
  readonly open: boolean;
  readonly reveal?: number;
  readonly scenario: Scenario;
  readonly story: BattleStoryOutcome;
  readonly viewer: FactionId | undefined;
}

/**
 * A battle with several sides that has no roll in any card: a combined group walked into an empty
 * place. Its card is the story alone.
 */
export function StoryCard({
  crises,
  focused,
  keyOf,
  onToggle,
  open,
  reveal,
  scenario,
  story,
  viewer
}: StoryCardProps): JSX.Element {
  const t = useT();
  const card = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (reveal !== undefined && card.current !== null) revealInPane(card.current);
  }, [reveal]);
  const mark: BattleMark = story.contested ? "still-fighting" : "taken";
  const attackers = listNames(
    story.sides.filter((side) => side.role === "attacker").map((side) => factionName(scenario, side.factionId))
  );
  const kind: BattleKind = story.site;
  return (
    <details
      className="battle-card"
      data-battle={keyOf}
      data-battle-kind={kind}
      data-focused={focused}
      data-mark={mark}
      data-places={story.territoryId}
      data-sides={story.sides.length}
      onToggle={(event) => {
        onToggle(event.currentTarget.open);
      }}
      open={open}
      ref={card}
    >
      <summary className="battle-card-summary">
        <span
          aria-hidden="true"
          className="battle-emblem"
          dangerouslySetInnerHTML={{ __html: emblemMarkup(markArt[mark]) }}
        />
        <span className="battle-card-heading">
          <span className="battle-kicker">
            {t(kickerWords[kind], { place: territoryName(scenario, story.territoryId) })}
          </span>
          <span className="battle-title">
            <span className="battle-mark">{t(markWords[mark])}</span>
          </span>
          <span className="battle-roles">
            <span className="battle-role">
              <RoleBadge role="attacker" />
              {attackers}
            </span>
          </span>
        </span>
      </summary>
      {open ? (
        <div className="battle-card-body">
          <BattleStory
            {...(crises === undefined ? {} : { crises })}
            scenario={scenario}
            story={story}
            viewer={viewer}
          />
        </div>
      ) : null}
    </details>
  );
}
