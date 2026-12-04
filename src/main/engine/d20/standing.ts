import { onGroundBoard } from "../air/pieces";
import { type Armies, armiesIn, compareIds, removeArmies, replaceArmies } from "../board";
import type { BattleDice } from "../dice";
import type { Leaving } from "../retreat";
import type { Occupation, Scenario, StandingRole, TerritoryId, UnitState } from "../types";
import { type BattleInput, fight, type PendingBattle, rollD20 } from "./battle";
import { cannotAttackAlone } from "./front";
import type { StandingRoles } from "./roles";
import { fightingSurvivors } from "./grades";
import { fightingSide } from "./modifiers";

/** The result of the d20 standing-battle step. */
export interface StandingResolution {
  readonly armies: Armies;
  readonly battles: readonly PendingBattle[];
  readonly leaving: readonly Leaving[];
}

/**
 * M27 on the d20 with fixed roles (item 23, C2). After every other battle, in each contested
 * territory, in territory id order, the stored attacker (`roles`) attacks the stored defender,
 * except where a battle was already fought this turn (`foughtIn`): the assault was that turn's
 * battle. Further attackers each fight their own battle against the same defender, all attackers
 * in faction id order, the defender's losses adding up. An attacker attacks with its units there
 * that are not demoralized (C4), without generals; one whose units cannot attack, or have no
 * attack, makes no battle that turn and keeps its role. The defender defends with all its units
 * there. Neither side has works; faction modifiers, barricades and the hooks apply. The attacker
 * stays whatever happens. A grade with ground "all" makes the defender retreat (M21); a partial
 * grade leaves both in place and its ground to the partition module (P4, P5).
 */
export function resolveStanding(
  scenario: Scenario,
  input: BattleInput,
  armies: Armies,
  dice: BattleDice,
  firstIndex: number,
  foughtIn: ReadonlySet<TerritoryId>,
  roles: StandingRoles
): StandingResolution {
  const { start } = input;
  const battles: PendingBattle[] = [];
  const leaving: Leaving[] = [];
  let current = armies;
  const shared = (Object.entries(roles) as [TerritoryId, StandingRole][]).filter(([id]) => !foughtIn.has(id)).sort(([left], [right]) => compareIds(left, right));

  for (const [territoryId, role] of shared) {
    const { defender } = role;
    const attackerIds = [role.attacker, ...(role.extraAttackers ?? [])].sort(compareIds);
    for (const attacker of attackerIds) {
      const present = armiesIn(current, territoryId).filter((unit) => onGroundBoard(scenario, start.raised, unit.id));
      const able = present.filter((unit) => unit.factionId === attacker && !unit.morale.demoralized);
      const defenders = present.filter((unit) => unit.factionId === defender);
      if (defenders.length === 0 || cannotAttackAlone(scenario, start, able) || standingAttack(scenario, input, able, territoryId) === 0) continue;
      const index = firstIndex + battles.length;
      const battle = fight(scenario, input, current, {
        attackerFactionId: attacker,
        attackers: able.map((unit) => ({ from: territoryId, unit })),
        context: { attackerFactionId: attacker, defenderFactionIds: [defender], diggingIn: false, territoryId },
        defenderRole: "defence",
        defenders: defenders.map((unit) => ({ from: territoryId, unit }))
      }, index, rollD20(dice(index)));

      const casualties = [battle.attackerCasualties, battle.defenderCasualties];
      const destroyed = casualties.flatMap((side) => side.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId));
      current = removeArmies(replaceArmies(current, casualties.flatMap((side) => side.survivors)), destroyed);
      const ousted = battle.grade.ground === "all";
      if (ousted) {
        leaving.push(...battle.defenderCasualties.survivors.map((unit): Leaving => ({ from: territoryId, kind: "retreat", report: { battleIndex: index }, unitId: unit.id })));
      }
      const defenderGone = ousted || fightingSurvivors(scenario, start, battle.defenderCasualties).length === 0;
      const remaining = present.filter((unit) => unit.factionId !== defender && current[unit.id] !== undefined);
      const occupation: Occupation = !defenderGone ? { kind: "held" }
        : fightingSurvivors(scenario, start, battle.attackerCasualties).length > 0 ? { factionId: attacker, kind: "taken" }
        : remaining.length > 0 ? { kind: "held" } : { kind: "left-empty" };
      battles.push({
        battle,
        report: {
          demoralizedUnitIds: [...battle.attackerCasualties.demoralized, ...battle.defenderCasualties.demoralized],
          losses: [...battle.attackerCasualties.losses, ...battle.defenderCasualties.losses],
          retreats: [],
          surrenderedUnitIds: []
        },
        site: { kind: "standing", occupation, territoryId }
      });
      // The defender is gone (only generals left count as gone): later attackers have no one to fight.
      if (defenderGone) break;
    }
  }
  return { armies: current, battles, leaving };
}

function standingAttack(scenario: Scenario, input: BattleInput, units: readonly UnitState[], territoryId: TerritoryId): number {
  return units.length === 0 ? 0 : fightingSide(scenario, input.start, units.map((unit) => ({ from: territoryId, unit })), "attack").value;
}
