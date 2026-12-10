import type { Settled } from "../retreat";
import type {
  ArmyEnding,
  ArmyStory,
  BattleOutcome,
  BattleSideStory,
  BattleStoryOutcome,
  Crisis,
  FactionId,
  HolderReason,
  Scenario,
  TerritoryId,
  UnitId
} from "../types";
import { hasMilitaryAccess, secretAccess, type SideAttack, type SidesBoard } from "./sides";

/** Where an army stands once its battle's sides are settled, before the turn's retreats are known. */
export type PlannedEnding = "held" | "guest" | "contested" | "leaving";

/** One group of a battle with several sides, as it fought. */
export interface PendingGroup {
  readonly attackLeft: number;
  readonly battleIndex?: number;
  readonly defence: number;
  readonly sides: readonly SideAttack[];
  readonly won: boolean;
}

/**
 * A battle with several sides, settled but not yet told: the turn's retreats and surrenders are
 * read into it when the report is made (`tellStory`).
 */
export interface PendingStory {
  readonly armies: readonly {
    readonly factionId: FactionId;
    readonly planned: PlannedEnding;
    readonly unitId: UnitId;
  }[];
  readonly contested: boolean;
  readonly crises: readonly Crisis[];
  readonly defence: number;
  readonly defenders: readonly { readonly factionId: FactionId; readonly guest: boolean; readonly value: number }[];
  readonly groups: readonly PendingGroup[];
  readonly holder?: { readonly factionId: FactionId; readonly reason: HolderReason };
  readonly site: BattleStoryOutcome["site"];
  readonly territoryId: TerritoryId;
}

/** Whether a battle needs its story told: more than one attacking side, a guest among the defenders, or a crisis. */
export function needsStory(story: Pick<PendingStory, "crises" | "defenders" | "groups">): boolean {
  const attackers = story.groups.reduce((sum, group) => sum + group.sides.length, 0);
  return attackers > 1 || story.defenders.some((side) => side.guest) || story.crises.length > 0;
}

/**
 * Inside the group that holds a place: every other side stays, as a guest where the holder grants
 * it Military Access there, else in a crisis with the holder (the place is contested between them
 * until it is settled or they go to war). Returns each side's ending and the crises begun.
 */
export function settleHoldingGroup(
  scenario: Scenario,
  board: SidesBoard,
  territoryId: TerritoryId,
  holder: FactionId,
  members: readonly FactionId[]
): { readonly crises: readonly Crisis[]; readonly endings: ReadonlyMap<FactionId, PlannedEnding> } {
  const endings = new Map<FactionId, PlannedEnding>([[holder, "held"]]);
  const crises: Crisis[] = [];
  for (const member of members) {
    if (member === holder) continue;
    if (hasMilitaryAccess(board, holder, member, territoryId)) {
      // Under secret access the guest is told as having stayed with the place held, not as a guest: others do not learn of the access.
      endings.set(member, secretAccess(board, holder, member, territoryId) ? "held" : "guest");
    } else {
      endings.set(member, "contested");
      crises.push({
        deadlineTurn: board.turnNumber + (scenario.diplomacy?.crisisTurns ?? 1),
        holder,
        other: member,
        territoryId,
        turn: board.turnNumber
      });
    }
  }
  return { crises, endings };
}

/**
 * The story of a battle with several sides, with the turn's retreats read in: an army that left
 * went home, was pushed back, or surrendered; one its battles destroyed is destroyed.
 */
export function tellStory(
  story: PendingStory,
  battles: readonly BattleOutcome[],
  settled: readonly Settled[]
): BattleStoryOutcome {
  const indexes = new Set(
    story.groups.flatMap((group) => (group.battleIndex === undefined ? [] : [group.battleIndex]))
  );
  const own = battles.filter((_battle, index) => indexes.has(index));
  const destroyed = new Set(
    own.flatMap((battle) => battle.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId))
  );
  const menLost = new Map<UnitId, number>();
  for (const battle of own) {
    for (const loss of battle.losses) menLost.set(loss.unitId, (menLost.get(loss.unitId) ?? 0) + loss.men);
  }
  const demoralized = new Set(own.flatMap((battle) => battle.demoralizedUnitIds));
  const leaving = new Map(settled.map((entry) => [entry.leaving.unitId, entry]));

  const endingOf = (planned: PlannedEnding, unitId: UnitId): ArmyEnding => {
    if (destroyed.has(unitId)) return { kind: "destroyed" };
    const went = leaving.get(unitId);
    if (went === undefined) return { kind: planned === "leaving" ? "held" : planned };
    if (went.kind === "surrendered") {
      menLost.set(unitId, (menLost.get(unitId) ?? 0) + went.men);
      return { kind: "surrendered" };
    }
    return went.kind === "retreated" ? { kind: "pushed-back", to: went.to } : { kind: "home", to: went.leaving.from };
  };
  const armies = story.armies.map(({ factionId, planned, unitId }): ArmyStory => ({
    ending: endingOf(planned, unitId),
    factionId,
    unitId
  }));

  const ofSide = (factionId: FactionId) => armies.filter((army) => army.factionId === factionId);
  const losses = (factionId: FactionId) => ({
    armiesLost: ofSide(factionId).filter(
      (army) => army.ending.kind === "destroyed" || army.ending.kind === "surrendered"
    ).length,
    demoralized: ofSide(factionId).filter((army) => demoralized.has(army.unitId)).length,
    menLost: ofSide(factionId).reduce((sum, army) => sum + (menLost.get(army.unitId) ?? 0), 0)
  });
  const split = story.groups.length > 1;
  const sides: BattleSideStory[] = [
    ...story.defenders.map((side): BattleSideStory => ({
      combinedWith: [],
      factionId: side.factionId,
      role: side.guest ? "guest" : "defender",
      split: false,
      value: side.value,
      ...losses(side.factionId)
    })),
    ...story.groups.flatMap((group, index) =>
      group.sides.map((side): BattleSideStory => ({
        combinedWith: group.sides.filter((other) => other.factionId !== side.factionId).map((other) => other.factionId),
        factionId: side.factionId,
        group: index,
        role: "attacker",
        split,
        value: side.attack,
        ...losses(side.factionId)
      }))
    )
  ];
  const order = new Map(sides.map((side, index) => [side.factionId, index]));
  return {
    armies: [...armies].sort((left, right) => (order.get(left.factionId) ?? 0) - (order.get(right.factionId) ?? 0)),
    contested: story.contested,
    ...(story.crises.length === 0 ? {} : { crises: story.crises }),
    defence: story.defence,
    groups: story.groups.map((group) => {
      const battle = group.battleIndex === undefined ? undefined : battles[group.battleIndex];
      return {
        attack: group.sides.reduce((sum, side) => sum + side.attack, 0),
        attackLeft: group.attackLeft,
        ...(group.battleIndex === undefined ? {} : { battleIndex: group.battleIndex }),
        defence: group.defence,
        factionIds: group.sides.map((side) => side.factionId),
        ...(battle === undefined
          ? {}
          : {
              roll: {
                column: battle.column,
                die: battle.die,
                grade: battle.grade,
                ground: battle.ground,
                oddsLabel: battle.oddsLabel,
                score: battle.score
              }
            }),
        won: group.won
      };
    }),
    ...(story.holder === undefined ? {} : { holder: story.holder }),
    kind: "battle-story",
    sides,
    site: story.site,
    split,
    territoryId: story.territoryId
  };
}
