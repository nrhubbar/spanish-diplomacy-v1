import { addMessages } from "../index";

/**
 * What the game says back to a change the player made: an order given, or why it can't be. Shown
 * in the card, beside the control that caused it. Loaded with the state, so kept short.
 */
export const feedback = addMessages({
  "feedback.tooFar": "{place} is too far for these units this turn.",
  "feedback.portFull": "The port at {place} has no room for another landing this turn.",
  "feedback.laneUsed": "The sea lane to {place} already carries a landing this turn.",
  "feedback.fleetInTheWay": "An enemy fleet bars the way to {place}.",
  "feedback.notAlone": "A general moves with a fighting unit.",
  "feedback.takenBack":
    "{count, plural, one {{unit} has no order now. It is ticked, ready for another.} other {# units have no order now. They are ticked, ready for another.}}",
  "feedback.disbandPlanned": "{count, plural, one {# unit disbands} other {# units disband}} at the end of the turn.",
  "feedback.moveGiven": "{count, plural, one {# unit} other {# units}} ordered to {place}.",
  "feedback.withdrawGiven": "{count, plural, one {# unit falls} other {# units fall}} back to {place}.",
  "feedback.flyGiven": "{unit} flies over {place}.",
  "feedback.flyGivenMany": "{count} aircraft fly over {place}.",
  "feedback.supportCapped": "At most {max} aircraft count on Air Support there. The others stay.",
  "feedback.flyGivenNowhere": "{unit} flies this turn.",
  "feedback.sackGiven": "{unit} goes at the end of the turn.",
  "feedback.playerNeeded": "Choose a local or computer player for {side}. Online play is coming later.",
  "feedback.recruitSlots": "At most {count, plural, one {# new unit} other {# new units}} a turn here.",
  "feedback.replenishPlanned": "{count, plural, one {# unit replenishes} other {# units replenish}}.",
  "feedback.dugIn": "{count, plural, one {# unit digs in} other {# units dig in}}.",
  "feedback.rest": "{count, plural, one {# unit rests} other {# units rest}}.",
  "feedback.supportCancelled": "Air Support over {places} is cancelled too. None of your units go there now.",
  "feedback.buildQueued": "Ordered. Paid when orders are revealed."
} as const);
