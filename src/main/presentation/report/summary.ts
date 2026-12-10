import type { ControlChange, FactionId, GameState, Scenario, TerritoryId, TurnOutcome } from "../../engine/types";
import { conditionMet } from "../../engine/manifest/conditions";
import { goalOf, victoryProgress } from "../../engine/victory";
import { type BattleGroup, groupBattles } from "../battle/battles";

/**
 * The Report card's numbers, for the player at the screen: what changed for them, every
 * side's standing against victory, and the turn's battles worst first. Codes and counts only;
 * the card words them.
 */

/** Places the viewer took and lost this turn, and the men they lost in battle. */
export interface Headline {
  readonly lost: readonly TerritoryId[];
  readonly menLost: number;
  readonly won: readonly TerritoryId[];
}

function holders(control: ControlChange["after"]): readonly FactionId[] {
  return control.kind === "controlled" ? [control.factionId] : control.factionIds;
}

/**
 * From the turn's control changes when the screen has them (the results screen), else from its
 * outcomes (last turn's report): battles that took a place, and territories taken whole. Either
 * way a place is won when the viewer comes to hold all of it, and lost when the viewer holds none
 * of it any more; contested ground the viewer still shares is neither. The outcomes cannot show a
 * place entered unopposed, nor whose a place taken whole was before.
 */
export function reportHeadline(
  outcomes: readonly TurnOutcome[],
  viewer: FactionId,
  controlChanges?: readonly ControlChange[]
): Headline {
  const won = new Set<TerritoryId>();
  const lost = new Set<TerritoryId>();
  if (controlChanges !== undefined) {
    for (const change of controlChanges) {
      const before = holders(change.before);
      const after = holders(change.after);
      const whole = (list: readonly FactionId[]): boolean => list.length === 1 && list[0] === viewer;
      if (whole(after) && !whole(before)) won.add(change.territoryId);
      if (before.includes(viewer) && !after.includes(viewer)) lost.add(change.territoryId);
    }
  } else {
    for (const outcome of outcomes) {
      if (outcome.kind === "territory-flipped") {
        if (outcome.factionId === viewer) won.add(outcome.territoryId);
        continue;
      }
      if (outcome.kind !== "battle" || outcome.site.kind === "meeting" || outcome.site.occupation.kind !== "taken")
        continue;
      const { territoryId } = outcome.site;
      if (outcome.site.occupation.factionId === viewer) won.add(territoryId);
      else if (outcome.defender.armies.some((army) => army.factionId === viewer)) lost.add(territoryId);
    }
  }
  const menLost = groupBattles(outcomes).reduce((sum, group) => sum + menLostIn(group, viewer), 0);
  return { lost: [...lost], menLost, won: [...won] };
}

/** The men a faction lost in a battle group: casualties and surrenders of its own armies. */
export function menLostIn(group: BattleGroup, factionId: FactionId): number {
  return group.battles.reduce((sum, { battle }) => {
    const own = new Set(
      [...battle.attacker.armies, ...battle.defender.armies]
        .filter((army) => army.factionId === factionId)
        .map((army) => army.unitId)
    );
    const casualties = battle.losses
      .filter((loss) => own.has(loss.unitId))
      .reduce((total, loss) => total + loss.men, 0);
    const surrendered = Object.entries(battle.surrenderedMen ?? {})
      .filter(([unitId]) => own.has(unitId as never))
      .reduce((total, [, men]) => total + men, 0);
    return sum + casualties + surrendered;
  }, 0);
}

/** Whether a faction lost the ground it defended in a battle group. */
export function lostGroundIn(group: BattleGroup, factionId: FactionId): boolean {
  return group.battles.some(
    ({ battle }) =>
      battle.site.kind !== "meeting" &&
      battle.site.occupation.kind === "taken" &&
      battle.site.occupation.factionId !== factionId &&
      battle.defender.armies.some((army) => army.factionId === factionId)
  );
}

function involved(group: BattleGroup, factionId: FactionId): boolean {
  return group.battles.some(
    ({ battle }) =>
      battle.attackerFactionId === factionId ||
      [...battle.attacker.armies, ...battle.defender.armies].some((army) => army.factionId === factionId)
  );
}

/**
 * The turn's battles worst first for the viewer: ground lost, then the most men lost, then the
 * rest of the viewer's battles, then everyone else's, each in the turn's order.
 */
export function battlesWorstFirst(
  outcomes: readonly TurnOutcome[],
  viewer: FactionId | undefined
): readonly BattleGroup[] {
  const groups = groupBattles(outcomes);
  if (viewer === undefined) return groups;
  const rank = groups.map((group, index) => ({
    group,
    index,
    involved: involved(group, viewer) ? 0 : 1,
    lost: lostGroundIn(group, viewer) ? 0 : 1,
    men: menLostIn(group, viewer)
  }));
  return rank
    .sort((a, b) => a.lost - b.lost || b.men - a.men || a.involved - b.involved || a.index - b.index)
    .map((entry) => entry.group);
}

/** One side's standing against victory: territories and cities held, and needed. */
export interface SideScore {
  readonly cities: { readonly held: number; readonly needed: number };
  readonly factionId: FactionId;
  /** A side with a goal of its own: how many of its conditions hold now, of how many. Absent: the share rule is its goal. */
  readonly goal?: { readonly held: number; readonly of: number };
  readonly territories: { readonly held: number; readonly needed: number };
}

/** Every side's score, the viewer's first, then the scenario's order. */
export function sideScores(scenario: Scenario, state: GameState, viewer: FactionId | undefined): readonly SideScore[] {
  const scores = victoryProgress(scenario, state).map((entry): SideScore => ({
    cities: { held: entry.citiesControlled, needed: entry.cityThreshold },
    factionId: entry.factionId,
    ...goalScore(scenario, state, entry.factionId),
    territories: { held: entry.territoriesControlled, needed: entry.territoryThreshold }
  }));
  return [
    ...scores.filter((entry) => entry.factionId === viewer),
    ...scores.filter((entry) => entry.factionId !== viewer)
  ];
}

function goalScore(scenario: Scenario, state: GameState, factionId: FactionId): Pick<SideScore, "goal"> {
  const goal = goalOf(scenario, factionId);
  if (goal === undefined) return {};
  return {
    goal: {
      held: goal.requires.filter((condition) => conditionMet(scenario, state, factionId, condition)).length,
      of: goal.requires.length
    }
  };
}
