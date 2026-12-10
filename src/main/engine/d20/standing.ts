import { onGroundBoard } from "../units/lookup";
import { mapNonEmpty } from "../objects";
import { type Armies, armiesIn, compareIds, removeArmies, replaceArmies } from "../board";
import type { BattleDice } from "../dice";
import type { Leaving } from "../retreat";
import type {
  Crisis,
  FactionId,
  GameState,
  Occupation,
  Scenario,
  StandingRole,
  TerritoryId,
  UnitState
} from "../types";
import { type BattleInput, fight, type FoughtBattle, type PendingBattle, rollD20 } from "./battle";
import { attackLeftOf, cannotAttackAlone, holderAmong } from "./front";
import {
  groupSides,
  hasMilitaryAccess,
  hostile,
  inCrisis,
  secretAccess,
  type SideAttack,
  type SideGroup,
  splitDefence
} from "./sides";
import { needsStory, type PendingStory, type PlannedEnding, settleHoldingGroup } from "./story";
import type { StandingRoles } from "./roles";
import { fightingSurvivors } from "./grades";
import { fightingSide } from "./modifiers";

/** The result of the d20 standing-battle step. */
export interface StandingResolution {
  readonly armies: Armies;
  readonly battles: readonly PendingBattle[];
  /** Crises its battles began. */
  readonly crises: readonly Crisis[];
  readonly leaving: readonly Leaving[];
  readonly stories: readonly PendingStory[];
}

/**
 * Standing battles on the d20 with fixed roles, under the rule of battles with several sides.
 * After every other battle, in each contested territory, in territory id order, the stored
 * attackers (`roles`) attack the stored defender, except where a battle was already fought this
 * turn (`foughtIn`): the assault was that turn's battle. The attackers are grouped as in any
 * battle (`groupSides`): sides not at war attack as one, and two or more groups split the
 * defence, each rolling against its share, the defender's losses adding up. An attacker attacks
 * with its units there that are not demoralized, without generals; a group whose units
 * cannot attack, or have no attack, makes no battle that turn and keeps its role. A side in a
 * crisis with the defender does not attack before the crisis's deadline. The defender defends
 * with all its units there. Neither side has works; faction modifiers, barricades and the hooks
 * apply. The attackers stay whatever happens. A grade with ground "all" makes the defender retreat;
 * among the groups that won, the one with the most attack left holds the place. A partial
 * grade leaves both in place and its ground to the partition module.
 */
export function resolveStanding(
  scenario: Scenario,
  input: BattleInput & { readonly board?: GameState },
  armies: Armies,
  dice: BattleDice,
  firstIndex: number,
  foughtIn: ReadonlySet<TerritoryId>,
  roles: StandingRoles
): StandingResolution {
  const board = input.board ?? input.start;
  const battles: PendingBattle[] = [];
  const crises: Crisis[] = [];
  const leaving: Leaving[] = [];
  const stories: PendingStory[] = [];
  let current = armies;
  const shared = (Object.entries(roles) as [TerritoryId, StandingRole][])
    .filter(([id]) => !foughtIn.has(id))
    .sort(([left], [right]) => compareIds(left, right));
  for (const [territoryId, role] of shared) {
    const site = standingSite(scenario, input, board, current, territoryId, role);
    if (site === undefined) continue;
    const fought = fightStanding(scenario, input, site, current, dice, firstIndex + battles.length);
    current = fought.armies;
    leaving.push(...fought.leaving);
    const verdict = judgeStanding(scenario, input.start, board, site, fought, current);
    crises.push(...(verdict.inGroup?.crises ?? []));
    battles.push(...pendingStanding(site, fought, verdict));
    const story = standingStory(scenario, input.start, board, site, fought, verdict);
    if (needsStory(story)) stories.push(story);
  }
  return { armies: current, battles, crises, leaving, stories };
}

/** One contested territory's standing battle, as it stands before the rolls. */
interface StandingSite {
  readonly able: readonly SideGroup[];
  /** Whether a unit defends beside the defender: its own, or a guest under Military Access from it there. */
  readonly beside: (unit: UnitState) => boolean;
  readonly defence: number;
  readonly defender: FactionId;
  readonly defenders: readonly UnitState[];
  readonly present: readonly UnitState[];
  readonly shares: readonly number[];
  readonly territoryId: TerritoryId;
  /** A group's units that attack: those not demoralized. */
  readonly unitsOf: (group: SideGroup) => readonly UnitState[];
}

/** The rolls of one territory. */
interface StandingFight {
  readonly armies: Armies;
  /** The defender is gone (only generals left count as gone). */
  readonly defenderGone: boolean;
  readonly leaving: readonly Leaving[];
  readonly rolls: readonly GroupRoll[];
}

interface GroupRoll {
  readonly battle: FoughtBattle;
  readonly group: SideGroup;
}

/** Who holds the place after the rolls. */
interface StandingVerdict {
  readonly holder: ReturnType<typeof holderAmong>;
  readonly inGroup: ReturnType<typeof settleHoldingGroup> | undefined;
  readonly occupation: Occupation;
  /** Units there that are neither the defender's nor beside it, still standing. */
  readonly remaining: readonly UnitState[];
  readonly won: (roll: GroupRoll) => boolean;
}

/**
 * The sides of a standing battle: the attackers grouped as in any battle, without those in a
 * crisis with the defender before its deadline, or with nothing that can attack. Undefined when
 * the defender has left or no group can attack.
 */
function standingSite(
  scenario: Scenario,
  input: BattleInput,
  board: GameState,
  current: Armies,
  territoryId: TerritoryId,
  role: StandingRole
): StandingSite | undefined {
  const { start } = input;
  const { defender } = role;
  const present = armiesIn(current, territoryId).filter((unit) => onGroundBoard(scenario, start.raised, unit.id));
  // The defender's guests (Military Access from it there) defend beside it, as in an assault, and leave with it if it is driven out.
  const attacking = new Set([role.attacker, ...(role.extraAttackers ?? [])]);
  const beside = (unit: UnitState): boolean =>
    unit.factionId === defender ||
    (!attacking.has(unit.factionId) && hasMilitaryAccess(board, defender, unit.factionId, territoryId));
  const defenders = present.filter(beside);
  if (!defenders.some((unit) => unit.factionId === defender)) return undefined;
  // A crisis pair is not at war until its deadline: the other side does not attack before then.
  const waiting = (attacker: FactionId): boolean =>
    inCrisis(board, territoryId, attacker, defender) !== undefined && !hostile(scenario, board, attacker, defender);
  const ableOf = (factionId: FactionId): readonly UnitState[] =>
    present.filter((unit) => unit.factionId === factionId && !unit.morale.demoralized);
  const sides: SideAttack[] = [role.attacker, ...(role.extraAttackers ?? [])]
    .sort(compareIds)
    .filter((factionId) => !waiting(factionId))
    .map((factionId) => ({ attack: standingAttack(scenario, input, ableOf(factionId), territoryId), factionId }))
    .filter((side) => side.attack > 0);
  const groups = groupSides(sides, (a, b) => hostile(scenario, board, a, b));
  const unitsOf = (group: SideGroup): readonly UnitState[] => group.sides.flatMap((side) => ableOf(side.factionId));
  const able = groups.filter((group) => !cannotAttackAlone(scenario, start, unitsOf(group)));
  if (able.length === 0) return undefined;
  const defence = fightingSide(
    scenario,
    start,
    defenders.map((unit) => ({ from: territoryId, unit })),
    "defence"
  ).value;
  const shares = splitDefence(
    defence,
    able.map((group) => group.attack)
  );
  return { able, beside, defence, defender, defenders, present, shares, territoryId, unitsOf };
}

/** Each group rolls against its share of the defence, until the defender is gone. */
function fightStanding(
  scenario: Scenario,
  input: BattleInput,
  site: StandingSite,
  armies: Armies,
  dice: BattleDice,
  firstIndex: number
): StandingFight {
  const { start } = input;
  const { able, territoryId } = site;
  const rolls: GroupRoll[] = [];
  const leaving: Leaving[] = [];
  let current = armies;
  let defenderGone = false;
  for (const [place, group] of able.entries()) {
    const members = mapNonEmpty(group.sides, (side) => side.factionId);
    const [lead] = members;
    const standingDefenders = armiesIn(current, territoryId).filter(
      (unit) => onGroundBoard(scenario, start.raised, unit.id) && site.beside(unit)
    );
    const index = firstIndex + rolls.length;
    const battle = fight(
      scenario,
      input,
      current,
      {
        attackerFactionId: lead,
        attackers: site.unitsOf(group).map((unit) => ({ from: territoryId, unit })),
        ...(members.length > 1 ? { combined: members } : {}),
        context: {
          attackerFactionId: lead,
          ...(members.length > 1 ? { attackerFactionIds: members } : {}),
          defenderFactionIds: [site.defender],
          diggingIn: false,
          territoryId
        },
        ...(able.length > 1 ? { defenceShare: site.shares[place] ?? site.defence } : {}),
        defenderRole: "defence",
        defenders: standingDefenders.map((unit) => ({ from: territoryId, unit }))
      },
      index,
      rollD20(dice(index))
    );
    rolls.push({ battle, group });
    const casualties = [battle.attackerCasualties, battle.defenderCasualties];
    const destroyed = casualties.flatMap((side) =>
      side.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId)
    );
    current = removeArmies(
      replaceArmies(
        current,
        casualties.flatMap((side) => side.survivors)
      ),
      destroyed
    );
    if (battle.grade.ground === "all") {
      leaving.push(
        ...battle.defenderCasualties.survivors.map((unit): Leaving => ({
          from: territoryId,
          kind: "retreat",
          report: { battleIndex: index },
          unitId: unit.id
        }))
      );
    }
    // Later groups have no one to fight.
    defenderGone =
      battle.grade.ground === "all" || fightingSurvivors(scenario, start, battle.defenderCasualties).length === 0;
    if (defenderGone) break;
  }
  return { armies: current, defenderGone, leaving, rolls };
}

/** The last group to roll wins when the defender is gone and it has fighters left; among winners, the most attack left holds. */
function judgeStanding(
  scenario: Scenario,
  start: GameState,
  board: GameState,
  site: StandingSite,
  fought: StandingFight,
  current: Armies
): StandingVerdict {
  const { defenderGone, rolls } = fought;
  const lastRoll = rolls.at(-1);
  const won = (roll: GroupRoll): boolean =>
    defenderGone && roll === lastRoll && fightingSurvivors(scenario, start, roll.battle.attackerCasualties).length > 0;
  const winners = rolls.filter(won);
  const holder = holderAmong(
    scenario,
    start,
    site.territoryId,
    winners.map(({ battle, group }) => ({
      attackLeft: attackLeftOf(scenario, start, battle),
      lead: group.sides[0].factionId
    }))
  );
  const holding = winners.find(({ group }) => group.sides[0].factionId === holder?.factionId);
  const inGroup =
    holder === undefined || holding === undefined
      ? undefined
      : settleHoldingGroup(
          scenario,
          board,
          site.territoryId,
          holder.factionId,
          holding.group.sides.map((side) => side.factionId)
        );
  const remaining = site.present.filter((unit) => !site.beside(unit) && current[unit.id] !== undefined);
  return { holder, inGroup, occupation: standingOccupation(defenderGone, holder, remaining), remaining, won };
}

/** What became of the place: held by the defender, taken by the holder, held by those left, or left empty. */
function standingOccupation(
  defenderGone: boolean,
  holder: StandingVerdict["holder"],
  remaining: readonly UnitState[]
): Occupation {
  if (!defenderGone) return { kind: "held" };
  if (holder !== undefined) return { factionId: holder.factionId, kind: "taken" };
  return remaining.length > 0 ? { kind: "held" } : { kind: "left-empty" };
}

function pendingStanding(site: StandingSite, fought: StandingFight, verdict: StandingVerdict): PendingBattle[] {
  return fought.rolls.map(({ battle }): PendingBattle => ({
    battle,
    report: {
      demoralizedUnitIds: [...battle.attackerCasualties.demoralized, ...battle.defenderCasualties.demoralized],
      losses: [...battle.attackerCasualties.losses, ...battle.defenderCasualties.losses],
      retreats: [],
      surrenderedUnitIds: []
    },
    site: { kind: "standing", occupation: verdict.occupation, territoryId: site.territoryId }
  }));
}

/** How a unit's turn ends there, for the story: the defender's side leaves when driven out, the attackers as their group settles. */
function plannedEnding(
  unit: UnitState,
  site: StandingSite,
  defenderGone: boolean,
  inGroup: StandingVerdict["inGroup"]
): PlannedEnding {
  if (unit.factionId === site.defender) return defenderGone ? "leaving" : "held";
  if (site.beside(unit)) return defenderGone ? "leaving" : "guest";
  return inGroup?.endings.get(unit.factionId) ?? "contested";
}

function standingStory(
  scenario: Scenario,
  start: GameState,
  board: GameState,
  site: StandingSite,
  fought: StandingFight,
  verdict: StandingVerdict
): PendingStory {
  const { defender, defenders, territoryId } = site;
  const { defenderGone, rolls } = fought;
  const { holder, inGroup } = verdict;
  const settledHere = (unit: UnitState): boolean => {
    const ending = inGroup?.endings.get(unit.factionId);
    return ending === "held" || ending === "guest";
  };
  const defended = defenderGone ? {} : { holder: { factionId: defender, reason: "defended" as const } };
  return {
    armies: [...defenders, ...site.able.flatMap(site.unitsOf)].map((unit) => ({
      factionId: unit.factionId,
      planned: plannedEnding(unit, site, defenderGone, inGroup),
      unitId: unit.id
    })),
    contested: !defenderGone || verdict.remaining.some((unit) => !settledHere(unit)),
    crises: inGroup?.crises ?? [],
    defence: site.defence,
    defenders: factionsIn(defenders).map((factionId) => ({
      factionId,
      // A guest under secret access is told as a defender: others do not learn of the access.
      guest: factionId !== defender && !secretAccess(board, defender, factionId, territoryId),
      value: fightingSide(
        scenario,
        start,
        defenders.filter((unit) => unit.factionId === factionId).map((unit) => ({ from: territoryId, unit })),
        "defence"
      ).value
    })),
    groups: site.able.map((group, place) => {
      const roll = rolls.find((entry) => entry.group === group);
      return {
        attackLeft: roll === undefined ? 0 : attackLeftOf(scenario, start, roll.battle),
        ...(roll === undefined ? {} : { battleIndex: roll.battle.index }),
        defence: site.shares[place] ?? site.defence,
        sides: group.sides,
        won: roll !== undefined && verdict.won(roll)
      };
    }),
    ...(holder === undefined ? defended : { holder }),
    site: "standing",
    territoryId
  };
}

/** The sides of some units, in id order. */
const factionsIn = (units: readonly UnitState[]): readonly FactionId[] =>
  [...new Set(units.map((unit) => unit.factionId))].sort(compareIds);

function standingAttack(
  scenario: Scenario,
  input: BattleInput,
  units: readonly UnitState[],
  territoryId: TerritoryId
): number {
  return units.length === 0
    ? 0
    : fightingSide(
        scenario,
        input.start,
        units.map((unit) => ({ from: territoryId, unit })),
        "attack"
      ).value;
}
