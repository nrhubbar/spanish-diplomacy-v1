import { addMessages } from "../index";

/**
 * The computer players' treaty reasons in words (`presentation/aiDiplomacy.ts`): why a treaty
 * scores as it does, what would change it, and why a computer kept or broke an agreement. Plain
 * English: no ids, no rule codes. Loaded on its own with the treaty words.
 */
export const aiDiplomacy = addMessages({
  "aiDiplomacy.clauseGain": "It helps them: {clause}",
  "aiDiplomacy.clauseCost": "It costs them: {clause}",
  "aiDiplomacy.termsGain": "The terms help them.",
  "aiDiplomacy.termsCost": "The terms cost them.",
  "aiDiplomacy.wantGain": "They covet {place}.",
  "aiDiplomacy.wantGainAnywhere": "They want to be free to act against ground they covet.",
  "aiDiplomacy.wantCost": "They do not want to lose {place}.",
  "aiDiplomacy.wantCostAnywhere": "They have designs on ground held by a side in this treaty.",
  "aiDiplomacy.distrustYou": "They don't trust you yet.",
  "aiDiplomacy.distrustSide": "They don't trust {side} yet.",
  "aiDiplomacy.trustSide": "They trust {side}'s word.",
  "aiDiplomacy.brokenBefore": "{side} has broken its word before.",
  "aiDiplomacy.waryYou": "They will not make promises with you while trust is this low.",
  "aiDiplomacy.warySide": "They will not make promises with {side} while trust is this low.",
  "aiDiplomacy.giftCap": "A gift this large is more than the giver's income allows.",
  "aiDiplomacy.pactAlly": "They will not attack {side}, who shares a pact with them.",
  "aiDiplomacy.private": "They have their own reasons.",
  "aiDiplomacy.poor": "They cannot afford that.",
  "aiDiplomacy.keepGround": "They will not give up ground they must hold.",
  "aiDiplomacy.victory": "This would hand {side} the victory.",
  "aiDiplomacy.duty": "They could not keep a promise like that.",
  "aiDiplomacy.repeatRefuse": "They will not give in to {side} again.",
  "aiDiplomacy.atWarYou": "They are at war with you.",
  "aiDiplomacy.atWarSide": "They are at war with {side}.",
  "aiDiplomacy.leaderGain": "{side} is too far ahead, and this treaty helps them.",
  "aiDiplomacy.leaderCold": "{side} is too far ahead for them to deal with.",
  "aiDiplomacy.leaderAimed": "This stands against {side}, who is far ahead.",
  "aiDiplomacy.patron": "They lean on {side}.",
  "aiDiplomacy.margin": "They ask a little profit before they sign.",
  "aiDiplomacy.talkWarm": "Your tone has warmed them.",
  "aiDiplomacy.talkCool": "Your tone has cooled them.",
  "aiDiplomacy.warAvoided": "They fear a war with {side}.",
  "aiDiplomacy.bluffCalled": "The threat from {side} looks empty.",
  "aiDiplomacy.repeatDemand": "{side} has made demands like this before.",
  "aiDiplomacy.askMore": "You ask for more than you offer.",
  "aiDiplomacy.signs": "They would sign this.",
  "aiDiplomacy.closeCall": "It is a close call.",

  "aiDiplomacy.addPayment": "Add this: {clause}",
  "aiDiplomacy.raisePayment": "Raise it to this: {clause}",
  "aiDiplomacy.dropClause": "Leave out this: {clause}",
  "aiDiplomacy.longer": "Make it last {turns, plural, one {# turn} other {# turns}}.",
  "aiDiplomacy.shorter": "Make it last only {turns, plural, one {# turn} other {# turns}}.",
  "aiDiplomacy.addPromise": "Add this: {clause}",
  "aiDiplomacy.addTrade": "Add this: {clause}",
  "aiDiplomacy.addBooks": "Add this: {clause}",
  "aiDiplomacy.nothing": "Nothing you can change here would make them sign.",

  "aiDiplomacy.keptWord": "{side} kept its word to {others}, though {place} tempted it.",
  "aiDiplomacy.keptWordAnywhere": "{side} kept its word to {others}.",
  "aiDiplomacy.brokeWord": "{side} broke its word to {others}: {place} was worth more to it than their trust.",
  "aiDiplomacy.brokeWordAnywhere": "{side} broke its word to {others}: it could not keep its promise.",
  "aiDiplomacy.gaveNotice": "{side} gave notice to end an agreement it no longer valued."
});
