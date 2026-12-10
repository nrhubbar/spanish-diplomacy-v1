import type { BattleStoryOutcome, Crisis, TurnOutcome } from "../../../engine/types";
import type { BattleGroup } from "../../battle/battles";
import { needsStoryCard } from "../../battle/story";
import { isBattle } from "../../battle/grades";

/**
 * Which turn's outcomes tell a battle with several sides, and which card each belongs to. A story
 * names its rolls by their place among the turn's battles, so it is matched to the card that
 * holds those battles, not by place: a story of a walk into an empty place has no roll at all
 * and gets a card of its own.
 */

/** The stories that get the story card, in the order they were told. */
export function storiesOf(outcomes: readonly TurnOutcome[]): readonly BattleStoryOutcome[] {
  return outcomes.filter(
    (outcome): outcome is BattleStoryOutcome => outcome.kind === "battle-story" && needsStoryCard(outcome)
  );
}

/** The outcome positions of the turn's battles, in order: a story's `battleIndex` counts among these. */
function battlePositions(outcomes: readonly TurnOutcome[]): readonly number[] {
  return outcomes.flatMap((outcome, position) => (isBattle(outcome) ? [position] : []));
}

/** The positions among the turn's outcomes of the battles a story rolled. */
function rolledAt(outcomes: readonly TurnOutcome[], story: BattleStoryOutcome): readonly number[] {
  const positions = battlePositions(outcomes);
  return story.groups.flatMap((group) => {
    const position = group.battleIndex === undefined ? undefined : positions[group.battleIndex];
    return position === undefined ? [] : [position];
  });
}

/** The story a battle card tells, when it is a battle with several sides. */
export function storyOfGroup(outcomes: readonly TurnOutcome[], group: BattleGroup): BattleStoryOutcome | undefined {
  return storiesOf(outcomes).find((story) =>
    rolledAt(outcomes, story).some((position) => group.battles.some((entry) => entry.index === position))
  );
}

/** A story with no roll in any battle card: a combined group that walked into an empty place. */
export interface StoryOnly {
  readonly key: string;
  readonly story: BattleStoryOutcome;
}

export function storiesWithoutBattle(
  outcomes: readonly TurnOutcome[],
  groups: readonly BattleGroup[]
): readonly StoryOnly[] {
  return storiesOf(outcomes)
    .filter((story) => !groups.some((group) => storyOfGroup(outcomes, group) === story))
    .map((story, index) => ({ key: `story:${story.territoryId}:${String(index)}`, story }));
}

/** Every crisis the turn began at a story's place: a combined operation can begin one per partner without access. */
export function crisesAt(outcomes: readonly TurnOutcome[], story: BattleStoryOutcome): readonly Crisis[] {
  return outcomes.flatMap((outcome) =>
    outcome.kind === "crisis-started" && outcome.crisis.territoryId === story.territoryId ? [outcome.crisis] : []
  );
}
