import { addMessages } from "../index";

/**
 * The air war in the turn report: the report's air lines and the air battle on a battle card.
 * Mission names (Patrol, Ground Support) are capitalised as the orders name them.
 */
export const air = addMessages({
  "air.onPatrol": "{unit} on Patrol",
  "air.onSupport": "{unit} on Ground Support",
  "air.antiAir": "Anti-air in {territory}",
  "air.attackers": "attackers",
  "air.defenders": "defenders",
  "air.clamp": "{raw}, counted as {score}",
  "air.supportEach": "+{each} × {count, plural, one {# aircraft} other {# aircraft}} = +{total}",
  "air.supportFrom": "+{total} from {count, plural, one {# aircraft} other {# aircraft}}",

  "air.bandNoSupport": "No Ground Support.",
  "air.bandAllHome": "Every aircraft returns home.",
  "air.bandAttackersSupport": "Attackers get Ground Support.",
  "air.bandDefendersSupport": "Defenders get Ground Support.",
  "air.bandAttackersDriven": "Attackers are driven off.",
  "air.bandDefendersDriven": "Defenders are driven off.",
  "air.bandAttackersLose": "Attackers lose {count, plural, one {one aircraft} other {# aircraft}}.",
  "air.bandDefendersLose": "Defenders lose {count, plural, one {one aircraft} other {# aircraft}}.",

  "air.shotDown": "{side} lost {unit}, shot down.",
  "air.supportAttack": "{sides} got Ground Support, {sum} on the attack roll.",
  "air.supportDefence": "{sides} got Ground Support, {sum} on the defence roll.",
  "air.wonNoSupport": "{side} won the air but had no Ground Support to give.",
  "air.home": "{side}'s aircraft returned home.",
  "air.homeOther": "{side}'s other aircraft returned home.",
  "air.driven": "{side}'s aircraft were driven off.",
  "air.drivenOther": "{side}'s other aircraft were driven off.",
  "air.noSupportGiven": "{side} gave no Ground Support.",

  "air.battle": "Air battle over {territory}, {attacker} against {defender}. {row} ({score}).",
  "air.battleSupport": "{sides} got Ground Support.",
  "air.battleNoSupport": "No Ground Support counted.",
  "air.battleLost": "{side} lost {unit}.",

  "air.raid": "{unit} raided {district}.",
  "air.raidShotDown": "The raider was shot down.",
  "air.raidNothing": "Nothing was hit.",
  "air.raidIncome": "Its income falls by {amount} next turn.",
  "air.raidIncomeSoon": "Its income falls next turn.",
  "air.raidContested": "No income to cut while {territory} is contested.",
  "air.raidNoIncome": "No income to cut there.",
  "air.raidBuilding": "{building} was hit.",
  "air.raidDevelopment": "{development} lost a level.",
  "air.raidNoTarget": "Nothing worth hitting.",
  "air.raidLosses": "{count, plural, one {# aircraft was} other {# aircraft were}} lost to fighters.",

  "air.resultAirEliminated": "Air eliminated",
  "air.resultBuildingHit": "Building hit",
  "air.resultIncomeCut": "Income cut 1 turn",
  "air.resultNothingHit": "Nothing hit",

  "air.recon": "Recon over {territory}. Its treasury, builds and recruits are visible until turn {turn}.",
  "air.intercepted": "{lost, plural, =0 {Fighters intercepted enemy aircraft over {territory}.} other {Fighters shot down # enemy aircraft over {territory}.}}",
  "air.supportNoBattle": "{unit} flew Ground Support over {territory}. No battle was fought there.",
  "air.supportUncounted": "{unit} flew Ground Support at {territory}. It did not count.",
  "air.supportGiven": "{unit} gave Ground Support in the battle for {territory}.",
  "air.grounded": "{unit} was grounded by the weather.",
  "air.didNotFly": "{unit} did not fly. {reason}",
  "air.rebased": "{unit} lost its airfield in {from} and flew to {to}.",
  "air.rebasedOrdered": "{unit} flew from {from} to its new base in {to}.",
  "air.lostOnGround": "{unit} lost its airfield in {from} and was destroyed on the ground."
} as const);
