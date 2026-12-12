import { addMessages } from "../index";

/**
 * The battle cards of the turn report: where a battle was, who holds the place now, the summary
 * line, and the note that explains a battle of more than two factions. Faction names take no "the".
 */
export const battle = addMessages({
  "battle.road": "the road between {places}",
  "battle.columnBelow": "below 1:1",
  "battle.column": "{column}:1",

  "battle.roadWon": "{side} won the road and moved on.",
  "battle.roadNone": "Neither faction won the road. Both turned back.",
  "battle.held": "{place} held by {sides}.",
  "battle.taken": "{side} took {place}.",
  "battle.leftEmpty": "{place} was left empty.",

  "battle.summaryBattles": "{count, plural, one {# battle} other {# battles}}",
  "battle.summaryTaken": "{count, plural, one {# territory} other {# territories}} changed hands",
  "battle.summaryMen": "{count, plural, one {# man} other {# men}} lost",
  "battle.summaryDestroyed": "{count, plural, one {# unit} other {# units}} destroyed",
  "battle.summaryDemoralized": "{count, plural, one {# unit} other {# units}} demoralized",

  "battle.meetingTitle": "How a meeting on the road is decided",
  "battle.meetingSetOut":
    "Units of {attacker} and {defender} set out along {road} from opposite ends and met on the way.",
  "battle.meetingFight":
    "{attacker} had the greater attack and attacked with {attack} against a defence of {defence}. On the road neither side gets a dug-in or side bonus.",
  "battle.meetingNone": "Neither faction won, so both returned to where they started.",
  "battle.meetingWon":
    "{side} won and carried on as if the road were clear. The other faction returned to where it started.",

  "battle.standingTitle": "Why units sharing a territory fought",
  "battle.standingSides": "Units of {sides} were all still in {place} after the other battles.",
  "battle.standingFight":
    "{attacker} began this battle, so it attacks again each turn while both sides stay: an attack of {attack} against a defence of {defence}. Sending more units in does not change who attacks.",
  "battle.standingRule":
    "Neither side gets a dug-in bonus in a standing battle. The defender can only hold or withdraw. Results apply as in any other battle, and a defender that must retreat leaves the territory.",

  "battle.entryTitle": "How several factions entering one territory are decided",
  "battle.entrySides": "No unit held {place} when {sides} entered it together.",
  "battle.entryDefender":
    "{defender} had the greatest attack, so it stood as defender, with its attack of {defence} as its defence and no dug-in bonus. The other factions fought it, splitting that defence in proportion to their attack.",

  "battle.assaultTitle": "How a battle with several attackers is decided",
  "battle.assaultSides":
    "{attackers} attacked {place} at once. Factions not at war with each other attacked as one, adding their attack. Factions at war split the defence in proportion to their attack, and each fought its share. Each result hit only the share of the defence it fought.",
  "battle.assaultResults":
    "The defenders' losses from every share added up. A result that drove them out counted only from a group that faced more than half of the defence.",

  "battle.claimNone": "No attack succeeded, so the defenders held {place}.",
  "battle.claimOne": "Only {side} succeeded, so it claimed {place} alone.",
  "battle.claimSeveral":
    "Several attackers succeeded. The one with the most attack left after its own losses holds the place. Attack left: {left}.",
  "battle.claimLeft": "{side} {attack}",
  "battle.claimMovedIn": "{side} holds it. The other winners stay, and the place is contested.",
  "battle.claimTie": "No winner was left to hold {place}, so it was left empty.",

  "battle.storyHeld": "{sides} fought for {place}. {holder} holds it.",
  "battle.storyContested": "{sides} fought for {place}. {holder} holds it, and the place is contested.",
  "battle.storyEmpty": "{sides} fought for {place}. Nobody holds it now.",

  "battle.airTitle": "Air battle",
  "battle.dieRoll": "Die roll {die}",
  "battle.outcome": "Outcome: ",
  "battle.airCaption": "What each score in the air gives",
  "battle.score": "Score",
  "battle.result": "Result",
  "battle.effect": "Effect",
  "battle.oddsWord": " odds",
  "battle.bandsCaption": "What each score does at {column}",
  "battle.noEffects": "No unit lost men or morale.",
  "battle.effect.destroyed": "{unit} was destroyed, losing {men} men.",
  "battle.effect.loss": "{unit} lost {men} men.",
  "battle.effect.demoralized": "{unit} was demoralized.",
  "battle.effect.retreat": "{unit} fell back to {place}.",
  "battle.effect.surrendered": "{unit} had nowhere to fall back and surrendered.",
  "battle.engagement": "{side} attack: {result}",
  "battle.total": "total {value} ",
  "battle.whoFought": "Who fought",
  "battle.whoCaption": "The units on each side and what each counted for",
  "battle.unitColumn": "Unit",
  "battle.countedColumn": "Counted for",
  "battle.from": " {dot} from {place}",
  "battle.grade.takesAll": "takes all",
  "battle.grade.noGround": "no ground",
  "battle.grade.districts": "{count, plural, one {# district changes hands} other {# districts change hands}}",
  "battle.grade.attacker": "attacker {effects}",
  "battle.grade.defender": "defender {effects}",
  "battle.grade.destroyed": "destroyed",
  "battle.grade.halfDemoralized": "half demoralized",
  "battle.grade.allDemoralized": "all demoralized",
  "battle.grade.weakestDestroyed": "weakest defender destroyed",
  "battle.grade.noEffect": "no effect"
} as const);
