import { addMessages } from "../index";

/**
 * The story card of a battle with several factions: each faction in order, its roll and losses, where
 * its units ended up, who holds the place and why, and the note that explains the rule with the
 * battle's own numbers. Faction names take no "the".
 */
export const battleStory = addMessages({
  "battleStory.you": "You",
  "battleStory.roleAttacker": "Attacker",
  "battleStory.roleDefender": "Defender",
  "battleStory.roleGuest": "Guest",

  "battleStory.leadAssault": "{attackers} attacked {place}, held by {defenders}.",
  "battleStory.leadEntry": "{attackers} entered {place} together. Nobody held it.",
  "battleStory.leadStanding": "{attackers} fought on in {place}, where all of them stood.",

  "battleStory.howAlone": "Fought alone.",
  "battleStory.howCombined":
    "Fought in a combined operation with {partners}. Their attack was added together and they rolled once.",
  "battleStory.attackBrought": "Brought an attack of {attack}.",
  "battleStory.defenceStood": "Stood with a defence of {defence}.",
  "battleStory.defenceGuest": "Stood as a guest with a defence of {defence}.",
  "battleStory.defenceTakes": "Each result fell only on the share of the defence that faced it.",
  "battleStory.facingWhole": "Faced the whole defence of {defence}.",
  "battleStory.facingShare": "Faced {share} of the defence of {defence}, which was split by attack.",
  "battleStory.facingEntry": "Faced {share} of the strongest faction's attack, which stood as the defence.",
  "battleStory.facingEntryWhole": "Faced the strongest faction's attack of {defence}, which stood as the defence.",
  "battleStory.rolled": "Odds {odds}. Rolled {die}, a score of {score}. Result: {grade}.",
  "battleStory.won": "It won its share of the fight.",
  "battleStory.lostShare": "It did not win its share of the fight.",
  "battleStory.walkedIn": "Nothing stood in its way, so there was no roll.",
  "battleStory.noAttack": "It could not attack, so there was no roll.",
  "battleStory.lostMen": "{men, plural, =0 {Lost no men.} one {Lost # man.} other {Lost # men.}}",
  "battleStory.lostUnits":
    "{count, plural, one {# unit destroyed or surrendered.} other {# units destroyed or surrendered.}}",
  "battleStory.demoralized": "{count, plural, one {# unit demoralized.} other {# units demoralized.}}",

  "battleStory.endHeld": "{unit} holds {place}.",
  "battleStory.endGuest": "{unit} stays in {place} as a guest.",
  "battleStory.endContested": "{unit} stays in {place}, which is contested.",
  "battleStory.endHome": "{unit} went home to {to}.",
  "battleStory.endPushed": "{unit} was pushed back to {to}.",
  "battleStory.endDestroyed": "{unit} was destroyed.",
  "battleStory.endSurrendered": "{unit} surrendered.",

  "battleStory.holdDefended": "{holder} held {place}. No attacking faction won its share.",
  "battleStory.holdOnly": "{holder} holds {place}. Only its group won, and {holder} brought the most attack in it.",
  "battleStory.holdMost":
    "{holder} holds {place}. Several groups won. Its group had the most attack left after its losses: {left} against {others}.",
  "battleStory.holdTie":
    "{holder} holds {place}. Several groups won with {left} attack left each. A tie goes to the faction holding the capital, then to the last holder of the place, then to a fixed order of the factions.",
  "battleStory.holdNobody": "Nobody holds {place} now.",
  "battleStory.contested": "The other winners stay, so {place} is contested.",
  "battleStory.crisisBegan":
    "{other} stayed without Military Access from {holder}, so a crisis began. It must be settled by the end of {when}.",

  "battleStory.infoName": "How this was decided",
  "battleStory.infoMore": "Every roll in detail",

  "battleStory.ruleSplit":
    "{attackers} attacked {place}, and they are not all on one side. The defence of {defence} was split by attack: {shares}. Each share rounds up, in the defender's favour.",
  "battleStory.ruleSplitShare": "{share} against {names} ({attack})",
  "battleStory.ruleWhole": "{attackers} attacked {place} against a defence of {defence}.",
  "battleStory.ruleEntry": "Nobody held {place}, so the strongest faction's attack stood as the defence.",
  "battleStory.ruleCombined":
    "{names} are not at war, so they attacked as one. Their attack of {attack} was added together and rolled once. The result applies to each of them alike, and each unit keeps its own morale and retreat.",
  "battleStory.ruleGuests":
    "Military Access lets a faction's units stand in the holder's ground as guests. Guests do not fight and do not contest the place.",
  "battleStory.ruleCrisis":
    "{other} stayed in {place} without Military Access, so a crisis began. By the end of {when}, {holder} must grant {other} Military Access there, or one of them must move all its units out. If not, they are at war and fight there.",
  "battleStory.ruleDefended": "No attacking faction won its share, so the defenders held.",
  "battleStory.ruleOnly": "One group won, so the faction that brought the most attack in it holds the place.",
  "battleStory.ruleMost":
    "Several groups won, so the group with the most attack left after its losses holds the place. The other winners stay and the place is contested.",
  "battleStory.ruleTie":
    "Several groups won with equal attack left. A tie goes to the faction holding the capital, then to the last holder of the place, then to a fixed order of the factions."
});
