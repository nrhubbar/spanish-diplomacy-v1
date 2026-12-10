import type {
  ArmyEnding,
  Crisis,
  BattleGroupStory,
  BattleSideStory,
  BattleStoryOutcome,
  FactionId,
  GradeId,
  Scenario,
  UnitId
} from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/battleStory";
import { turnLabel } from "../turn/calendar";
import { factionName, listNames, territoryName, unitName } from "../words/names";
import { requireGrade } from "./grades";

/**
 * The story card of a battle with several sides, as rows of plain words: each side in order (the
 * viewer's first), its group, the defence it faced, its roll, its losses and where its units ended
 * up, then who holds the place and why. Pure: the card only lays the rows out.
 */

/**
 * The crises a battle began: one for each partner that stayed without access (`settleHoldingGroup`).
 * The report also reads every `crisis-started` outcome at the place and passes them in.
 */
export const storyCrises = (story: BattleStoryOutcome): readonly Crisis[] => story.crises ?? [];

/** Whether a battle gets the story card: two or more attacking sides. Two-sided battles keep their card. */
export function needsStoryCard(story: BattleStoryOutcome): boolean {
  return story.sides.filter((side) => side.role === "attacker").length >= 2;
}

/** One unit's ending, in a line. */
export interface StoryUnitLine {
  readonly kind: ArmyEnding["kind"];
  readonly text: string;
  readonly unitId: UnitId;
}

/** One side of the story. */
export interface StorySideView {
  readonly factionId: FactionId;
  /** Lines in order: how it fought, what it brought, the defence it faced, its roll, its result, its losses. */
  readonly facts: readonly string[];
  readonly name: string;
  readonly role: BattleSideStory["role"];
  readonly roleText: string;
  readonly units: readonly StoryUnitLine[];
  readonly you: boolean;
}

export interface StoryView {
  /** Who holds the place and why, and what is left to settle. */
  readonly holder: readonly string[];
  readonly lead: string;
  readonly rule: StoryRule;
  readonly sides: readonly StorySideView[];
}

/** The rule behind the battle, with its own numbers: the info button's text. */
export interface StoryRule {
  readonly name: string;
  readonly steps: readonly string[];
}

const roleWords = {
  attacker: "battleStory.roleAttacker",
  defender: "battleStory.roleDefender",
  guest: "battleStory.roleGuest"
} as const;

/** The viewer's side first, the others in the order the story tells them. */
function viewerFirst<Item extends { readonly factionId: FactionId }>(
  items: readonly Item[],
  viewer: FactionId | undefined
): readonly Item[] {
  return [...items.filter((item) => item.factionId === viewer), ...items.filter((item) => item.factionId !== viewer)];
}

function gradeName(scenario: Scenario, grade: GradeId): string {
  return requireGrade(scenario, grade).name;
}

function endingText(scenario: Scenario, story: BattleStoryOutcome, unitId: UnitId, ending: ArmyEnding): string {
  const unit = unitName(scenario, unitId);
  const place = territoryName(scenario, story.territoryId);
  switch (ending.kind) {
    case "held":
      return t("battleStory.endHeld", { place, unit });
    case "guest":
      return t("battleStory.endGuest", { place, unit });
    case "contested":
      return t("battleStory.endContested", { place, unit });
    case "home":
      return t("battleStory.endHome", { to: territoryName(scenario, ending.to), unit });
    case "pushed-back":
      return t("battleStory.endPushed", { to: territoryName(scenario, ending.to), unit });
    case "destroyed":
      return t("battleStory.endDestroyed", { unit });
    case "surrendered":
      return t("battleStory.endSurrendered", { unit });
  }
}

/** What a group rolled, in words, with how it came out. */
function rollFacts(scenario: Scenario, group: BattleGroupStory): readonly string[] {
  const { roll } = group;
  if (roll === undefined) return [t(group.won ? "battleStory.walkedIn" : "battleStory.noAttack")];
  return [
    t("battleStory.rolled", {
      die: String(roll.die),
      grade: gradeName(scenario, roll.grade),
      odds: roll.oddsLabel,
      score: String(roll.score)
    }),
    t(group.won ? "battleStory.won" : "battleStory.lostShare")
  ];
}

function lossFacts(side: BattleSideStory): readonly string[] {
  return [
    t("battleStory.lostMen", { men: side.menLost }),
    ...(side.armiesLost > 0 ? [t("battleStory.lostUnits", { count: side.armiesLost })] : []),
    ...(side.demoralized > 0 ? [t("battleStory.demoralized", { count: side.demoralized })] : [])
  ];
}

function attackerFacts(scenario: Scenario, story: BattleStoryOutcome, side: BattleSideStory): readonly string[] {
  const group = story.groups[side.group ?? 0];
  if (group === undefined) return [];
  const defence = story.defence;
  const entry = story.site === "entry";
  const facing = story.split
    ? t(entry ? "battleStory.facingEntry" : "battleStory.facingShare", { defence, share: group.defence })
    : t(entry ? "battleStory.facingEntryWhole" : "battleStory.facingWhole", { defence: group.defence });
  return [
    side.combinedWith.length === 0
      ? t("battleStory.howAlone")
      : t("battleStory.howCombined", { partners: listNames(side.combinedWith.map((id) => factionName(scenario, id))) }),
    t("battleStory.attackBrought", { attack: side.value }),
    facing,
    ...rollFacts(scenario, group),
    ...lossFacts(side)
  ];
}

function defenderFacts(side: BattleSideStory): readonly string[] {
  return [
    t(side.role === "guest" ? "battleStory.defenceGuest" : "battleStory.defenceStood", { defence: side.value }),
    t("battleStory.defenceTakes"),
    ...lossFacts(side)
  ];
}

function sideView(
  scenario: Scenario,
  story: BattleStoryOutcome,
  side: BattleSideStory,
  viewer: FactionId | undefined
): StorySideView {
  return {
    facts: side.role === "attacker" ? attackerFacts(scenario, story, side) : defenderFacts(side),
    factionId: side.factionId,
    name: factionName(scenario, side.factionId),
    role: side.role,
    roleText: t(roleWords[side.role]),
    units: story.armies
      .filter((army) => army.factionId === side.factionId)
      .map((army) => ({
        kind: army.ending.kind,
        text: endingText(scenario, story, army.unitId, army.ending),
        unitId: army.unitId
      })),
    you: side.factionId === viewer
  };
}

/** The deadline as a calendar label: "Turn 2 · Late July 1936". */
export function deadlineLabel(scenario: Scenario, turn: number): string {
  return turnLabel(scenario, turn);
}

/** Who holds the place and why, then what is left to settle. */
function holderLines(scenario: Scenario, story: BattleStoryOutcome, crises: readonly Crisis[]): readonly string[] {
  const place = territoryName(scenario, story.territoryId);
  const { holder } = story;
  if (holder === undefined) return [t("battleStory.holdNobody", { place })];
  const name = factionName(scenario, holder.factionId);
  const winners = story.groups.filter((group) => group.won);
  const mine = winners.find((group) => group.factionIds[0] === holder.factionId);
  const left = mine?.attackLeft ?? 0;
  const why = ((): string => {
    switch (holder.reason) {
      case "defended":
        return t("battleStory.holdDefended", { holder: name, place });
      case "only-winner":
        return t("battleStory.holdOnly", { holder: name, place });
      case "most-attack-left":
        return t("battleStory.holdMost", {
          holder: name,
          left,
          others: listNames(winners.filter((group) => group !== mine).map((group) => String(group.attackLeft))),
          place
        });
      case "tie-broken":
        return t("battleStory.holdTie", { holder: name, left, place });
    }
  })();
  return [
    why,
    ...(crises.length === 0
      ? story.contested && winners.length > 1
        ? [t("battleStory.contested", { place })]
        : []
      : crises.map((crisis) =>
          t("battleStory.crisisBegan", {
            holder: factionName(scenario, crisis.holder),
            other: factionName(scenario, crisis.other),
            when: deadlineLabel(scenario, crisis.deadlineTurn)
          })
        ))
  ];
}

/** The rule with this battle's numbers. */
export function storyRule(
  scenario: Scenario,
  story: BattleStoryOutcome,
  crises: readonly Crisis[] = storyCrises(story)
): StoryRule {
  const place = territoryName(scenario, story.territoryId);
  const names = (ids: readonly FactionId[]): string => listNames(ids.map((id) => factionName(scenario, id)));
  const attackers = names(story.sides.filter((side) => side.role === "attacker").map((side) => side.factionId));
  const shares = story.groups.map((group) =>
    t("battleStory.ruleSplitShare", { attack: group.attack, names: names(group.factionIds), share: group.defence })
  );
  const guests =
    story.sides.some((side) => side.role === "guest") || story.armies.some((army) => army.ending.kind === "guest");
  const reasons = {
    defended: "battleStory.ruleDefended",
    "most-attack-left": "battleStory.ruleMost",
    "only-winner": "battleStory.ruleOnly",
    "tie-broken": "battleStory.ruleTie"
  } as const;
  const { holder } = story;
  return {
    name: t("battleStory.infoName"),
    steps: [
      story.split
        ? t("battleStory.ruleSplit", { attackers, defence: story.defence, place, shares: listNames(shares) })
        : t("battleStory.ruleWhole", { attackers, defence: story.defence, place }),
      ...(story.site === "entry" ? [t("battleStory.ruleEntry", { place })] : []),
      ...story.groups
        .filter((group) => group.factionIds.length > 1)
        .map((group) => t("battleStory.ruleCombined", { attack: group.attack, names: names(group.factionIds) })),
      ...(holder === undefined ? [] : [t(reasons[holder.reason])]),
      ...(guests ? [t("battleStory.ruleGuests")] : []),
      ...crises.map((crisis) =>
        t("battleStory.ruleCrisis", {
          holder: factionName(scenario, crisis.holder),
          other: factionName(scenario, crisis.other),
          place,
          when: deadlineLabel(scenario, crisis.deadlineTurn)
        })
      )
    ]
  };
}

/** The whole story, the viewer's side first. */
export function storyView(
  scenario: Scenario,
  story: BattleStoryOutcome,
  viewer: FactionId | undefined,
  crises: readonly Crisis[] = storyCrises(story)
): StoryView {
  const place = territoryName(scenario, story.territoryId);
  const attackers = listNames(
    story.sides.filter((side) => side.role === "attacker").map((side) => factionName(scenario, side.factionId))
  );
  const defenders = listNames(
    story.sides.filter((side) => side.role !== "attacker").map((side) => factionName(scenario, side.factionId))
  );
  const lead =
    story.site === "entry"
      ? t("battleStory.leadEntry", { attackers, place })
      : story.site === "standing"
        ? t("battleStory.leadStanding", { attackers, place })
        : t("battleStory.leadAssault", { attackers, defenders, place });
  return {
    holder: holderLines(scenario, story, crises),
    lead,
    rule: storyRule(scenario, story, crises),
    sides: viewerFirst(story.sides, viewer).map((side) => sideView(scenario, story, side, viewer))
  };
}
