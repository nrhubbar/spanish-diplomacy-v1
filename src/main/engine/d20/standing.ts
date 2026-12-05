import { onGroundBoard } from "../air/pieces";
import { type Armies, armiesIn, compareIds, removeArmies, replaceArmies } from "../board";
import type { BattleDice } from "../dice";
import type { Leaving } from "../retreat";
import type { Crisis, FactionId, GameState, Occupation, Scenario, StandingRole, TerritoryId, UnitState } from "../types";
import { type BattleInput, fight, type FoughtBattle, type PendingBattle, rollD20 } from "./battle";
import { cannotAttackAlone, holderAmong } from "./front";
import { fightingValue } from "./rules";
import { groupSides, hasMilitaryAccess, hostile, inCrisis, secretAccess, type SideAttack, type SideGroup, splitDefence } from "./sides";
import { needsStory, type PendingStory, settleHoldingGroup } from "./story";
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
 * M27 on the d20 with fixed roles (item 23, C2), under the rule of battles with several sides.
 * After every other battle, in each contested territory, in territory id order, the stored
 * attackers (`roles`) attack the stored defender, except where a battle was already fought this
 * turn (`foughtIn`): the assault was that turn's battle. The attackers are grouped as in any
 * battle (`groupSides`): sides not at war attack as one, and two or more groups split the
 * defence, each rolling against its share, the defender's losses adding up. An attacker attacks
 * with its units there that are not demoralized (C4), without generals; a group whose units
 * cannot attack, or have no attack, makes no battle that turn and keeps its role. A side in a
 * crisis with the defender does not attack before the crisis's deadline. The defender defends
 * with all its units there. Neither side has works; faction modifiers, barricades and the hooks
 * apply. The attackers stay whatever happens. A grade with ground "all" makes the defender retreat
 * (M21); among the groups that won, the one with the most attack left holds the place. A partial
 * grade leaves both in place and its ground to the partition module (P4, P5).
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
  const { start } = input;
  const board = input.board ?? start;
  const battles: PendingBattle[] = [];
  const crises: Crisis[] = [];
  const leaving: Leaving[] = [];
  const stories: PendingStory[] = [];
  let current = armies;
  const shared = (Object.entries(roles) as [TerritoryId, StandingRole][]).filter(([id]) => !foughtIn.has(id)).sort(([left], [right]) => compareIds(left, right));

  for (const [territoryId, role] of shared) {
    const { defender } = role;
    const present = armiesIn(current, territoryId).filter((unit) => onGroundBoard(scenario, start.raised, unit.id));
    // The defender's guests (Military Access from it there) defend beside it, as in an assault, and leave with it if it is driven out.
    const attacking = new Set([role.attacker, ...(role.extraAttackers ?? [])]);
    const beside = (unit: UnitState): boolean => unit.factionId === defender
      || (!attacking.has(unit.factionId) && hasMilitaryAccess(board, defender, unit.factionId, territoryId));
    const defenders = present.filter(beside);
    if (!defenders.some((unit) => unit.factionId === defender)) continue;
    // A crisis pair is not at war until its deadline: the other side does not attack before then.
    const waiting = (attacker: FactionId): boolean => {
      const crisis = inCrisis(board, territoryId, attacker, defender);
      return crisis !== undefined && !hostile(scenario, board, attacker, defender);
    };
    const ableOf = (factionId: FactionId): readonly UnitState[] => present.filter((unit) => unit.factionId === factionId && !unit.morale.demoralized);
    const sides: SideAttack[] = [role.attacker, ...(role.extraAttackers ?? [])].sort(compareIds)
      .filter((factionId) => !waiting(factionId))
      .map((factionId) => ({ attack: standingAttack(scenario, input, ableOf(factionId), territoryId), factionId }))
      .filter((side) => side.attack > 0);
    const groups = groupSides(sides, (a, b) => hostile(scenario, board, a, b));
    const unitsOf = (group: SideGroup): readonly UnitState[] => group.sides.flatMap((side) => ableOf(side.factionId));
    const able = groups.filter((group) => !cannotAttackAlone(scenario, start, unitsOf(group)));
    if (able.length === 0) continue;
    const defence = fightingSide(scenario, start, defenders.map((unit) => ({ from: territoryId, unit })), "defence").value;
    const shares = splitDefence(defence, able.map((group) => group.attack));
    const rolls: { readonly battle: FoughtBattle; readonly group: SideGroup }[] = [];
    let defenderGone = false;
    for (const [place, group] of able.entries()) {
      const members = group.sides.map((side) => side.factionId);
      const lead = members[0] as FactionId;
      const standingDefenders = armiesIn(current, territoryId).filter((unit) => onGroundBoard(scenario, start.raised, unit.id) && beside(unit));
      const index = firstIndex + battles.length + rolls.length;
      const battle = fight(scenario, input, current, {
        attackerFactionId: lead,
        attackers: unitsOf(group).map((unit) => ({ from: territoryId, unit })),
        ...(members.length > 1 ? { combined: members } : {}),
        context: { attackerFactionId: lead, ...(members.length > 1 ? { attackerFactionIds: members } : {}), defenderFactionIds: [defender], diggingIn: false, territoryId },
        ...(able.length > 1 ? { defenceShare: shares[place] ?? defence } : {}),
        defenderRole: "defence",
        defenders: standingDefenders.map((unit) => ({ from: territoryId, unit }))
      }, index, rollD20(dice(index)));
      rolls.push({ battle, group });
      const casualties = [battle.attackerCasualties, battle.defenderCasualties];
      const destroyed = casualties.flatMap((side) => side.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId));
      current = removeArmies(replaceArmies(current, casualties.flatMap((side) => side.survivors)), destroyed);
      if (battle.grade.ground === "all") {
        leaving.push(...battle.defenderCasualties.survivors.map((unit): Leaving => ({ from: territoryId, kind: "retreat", report: { battleIndex: index }, unitId: unit.id })));
      }
      // The defender is gone (only generals left count as gone): later groups have no one to fight.
      defenderGone = battle.grade.ground === "all" || fightingSurvivors(scenario, start, battle.defenderCasualties).length === 0;
      if (defenderGone) break;
    }

    const lastRoll = rolls.at(-1);
    const won = (roll: (typeof rolls)[number]): boolean => defenderGone && roll === lastRoll && fightingSurvivors(scenario, start, roll.battle.attackerCasualties).length > 0;
    const winners = rolls.filter(won);
    const holder = holderAmong(scenario, start, territoryId, winners.map(({ battle, group }) => ({
      attackLeft: battle.attackerCasualties.survivors.reduce((sum, unit) => sum + fightingValue(scenario, start.raised, unit, "attack"), 0),
      lead: group.sides[0]?.factionId as FactionId
    })));
    const holding = winners.find(({ group }) => group.sides[0]?.factionId === holder?.factionId);
    const inGroup = holder === undefined || holding === undefined ? undefined : settleHoldingGroup(scenario, board, territoryId, holder.factionId, holding.group.sides.map((side) => side.factionId));
    crises.push(...(inGroup?.crises ?? []));
    const remaining = present.filter((unit) => !beside(unit) && current[unit.id] !== undefined);
    const occupation: Occupation = !defenderGone ? { kind: "held" }
      : holder !== undefined ? { factionId: holder.factionId, kind: "taken" }
      : remaining.length > 0 ? { kind: "held" } : { kind: "left-empty" };
    const pending = rolls.map(({ battle }): PendingBattle => ({
      battle,
      report: {
        demoralizedUnitIds: [...battle.attackerCasualties.demoralized, ...battle.defenderCasualties.demoralized],
        losses: [...battle.attackerCasualties.losses, ...battle.defenderCasualties.losses],
        retreats: [],
        surrenderedUnitIds: []
      },
      site: { kind: "standing", occupation, territoryId }
    }));
    battles.push(...pending);

    const story: PendingStory = {
      armies: [...defenders, ...able.flatMap(unitsOf)].map((unit) => ({
        factionId: unit.factionId,
        planned: unit.factionId === defender ? (defenderGone ? "leaving" : "held")
          : beside(unit) ? (defenderGone ? "leaving" : "guest")
            : inGroup?.endings.get(unit.factionId) ?? "contested",
        unitId: unit.id
      })),
      contested: !defenderGone || remaining.some((unit) => inGroup?.endings.get(unit.factionId) !== "held" && inGroup?.endings.get(unit.factionId) !== "guest"),
      crises: inGroup?.crises ?? [],
      defence,
      defenders: factionsIn(defenders).map((factionId) => ({
        factionId,
        // A guest under secret access is told as a defender: others do not learn of the access.
        guest: factionId !== defender && !secretAccess(board, defender, factionId, territoryId),
        value: fightingSide(scenario, start, defenders.filter((unit) => unit.factionId === factionId).map((unit) => ({ from: territoryId, unit })), "defence").value
      })),
      groups: able.map((group, place) => {
        const roll = rolls.find((entry) => entry.group === group);
        return {
          attackLeft: roll === undefined ? 0 : roll.battle.attackerCasualties.survivors.reduce((sum, unit) => sum + fightingValue(scenario, start.raised, unit, "attack"), 0),
          ...(roll === undefined ? {} : { battleIndex: roll.battle.index }),
          defence: shares[place] ?? defence,
          sides: group.sides,
          won: roll !== undefined && won(roll)
        };
      }),
      ...(holder !== undefined ? { holder } : defenderGone ? {} : { holder: { factionId: defender, reason: "defended" as const } }),
      site: "standing",
      territoryId
    };
    if (needsStory(story)) stories.push(story);
  }
  return { armies: current, battles, crises, leaving, stories };
}

/** The sides of some units, in id order. */
const factionsIn = (units: readonly UnitState[]): readonly FactionId[] => [...new Set(units.map((unit) => unit.factionId))].sort(compareIds);

function standingAttack(scenario: Scenario, input: BattleInput, units: readonly UnitState[], territoryId: TerritoryId): number {
  return units.length === 0 ? 0 : fightingSide(scenario, input.start, units.map((unit) => ({ from: territoryId, unit })), "attack").value;
}
