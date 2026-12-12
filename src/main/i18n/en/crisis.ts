import { addMessages } from "../index";

/**
 * The crisis banner: two factions in one place without Military Access between them, after a combined
 * attack. It says who, where, by when and what settles it. Faction names take no "the".
 */
export const crisis = addMessages({
  "crisis.title": "Crisis in {place}",
  "crisis.holder":
    "{other} stayed in {place} without your Military Access. Grant {other} Military Access, or move all your units out of {place}, before the end of {when}. Otherwise you will be at war with {other}.",
  "crisis.other":
    "You stayed in {place} without Military Access from {holder}. Ask {holder} for Military Access, or move all your units out of {place}, before the end of {when}. Otherwise you will be at war with {holder}.",
  "crisis.endedTitle": "Crisis in {place} is over",
  "crisis.endedAccess": "{holder} granted {other} Military Access, so {other} stays there as a guest.",
  "crisis.endedSettled": "{holder} and {other} settled it between them.",
  "crisis.endedWithdrawn": "Only one of {holder} and {other} still has units there.",
  "crisis.endedWar": "It was not settled in time. {holder} and {other} are at war and fight there.",
  "crisis.talks": "Talk",
  "crisis.openPlace": "Open",
  "crisis.openPlaceLabel": "Open {place}",
  "crisis.drawHolder": "Grant",
  "crisis.drawOther": "Ask",
  "crisis.drawHolderLabel": "Draw up Military Access for {other}",
  "crisis.drawOtherLabel": "Ask {holder} for Military Access",
  "crisis.talksLabel": "Open talks with {counterpart}",
  "crisis.briefOpen": "Settle it by the end of {when}.",
  "crisis.briefAccess": "Settled by Military Access.",
  "crisis.briefSettled": "Settled.",
  "crisis.briefWithdrawn": "Settled by a withdrawal.",
  "crisis.briefWar": "Ended in war.",
  "crisis.region": "Crises"
});
