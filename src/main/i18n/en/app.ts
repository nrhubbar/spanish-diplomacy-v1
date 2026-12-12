import { addMessages } from "../index";

/**
 * The screens of a game: setup, hand-off, the briefing, and the top bar's timer and treasury chips.
 * Loads with the game (`runtime/`); the first screens' words are `home`.
 */
export const app = addMessages({
  "app.loadingMap": "Loading the map",

  "app.setup.kicker": "New campaign {dot} {scenario}",
  "app.setup.title": "Choose the players",
  "app.setup.scenario": "Scenario",
  "app.setup.copy": "Give each faction to a player at this device or to the computer.",
  "app.setup.player": "Player",
  "app.setup.start": "Start",
  "app.setup.startAs": "Start as {side}",

  "app.timer.legend": "Turn timer",
  "app.timer.warnMinute": "One minute left to plan this turn.",
  "app.timer.warnSeconds": "Ten seconds left. Planned orders go in when time runs out.",
  "app.timer.off": "Off",
  "app.timer.hours": "{n} h",
  "app.timer.minutes": "{n} min",
  "app.timer.hint":
    "Each clock runs only while its player plans. Turn 1 gets double time. When time runs out, the orders given so far go in.",
  "app.timer.left": "Time left to plan: {time}",
  "app.timer.pause": "Pause the turn timer",
  "app.timer.paused": "Paused",
  "app.timer.resume": "Resume",
  "app.timer.pauseCopy": "{time} left to plan. The clock waits until you resume.",

  "app.handoff.title": "Pass to {side}",
  "app.handoff.first": "When the {side} player has the device, begin planning.",
  "app.handoff.next": "{from} has submitted its orders. Pass the device to the {side} player.",
  "app.handoff.continue": "Continue",

  "app.briefing.territories": "Territories",
  "app.briefing.cities": "Cities",
  "app.briefing.standing": "{held} held, {needed} of {total} needed",
  "app.briefing.meter": "{label}: {standing}",
  "app.briefing.meterValue": ": {standing}",

  "app.ledger.title": "Earnings",
  "app.ledger.territories": "Territories",
  "app.ledger.trade": "Trade",
  "app.ledger.tradeNone": "No trade partners",
  "app.ledger.tradeLine": "{percent}% × {name}'s income = {gain}",
  "app.ledger.tradeExpires": "{turns, plural, one {Expires in # turn} other {Expires in # turns}}",
  "app.ledger.tradeNoEnd": "No end",
  "app.ledger.tradeBorder": "Connected by the border at {territory}",
  "app.ledger.tradeSea": "Connected by sea from {port}",
  "app.ledger.spending": "Spending",
  "app.ledger.nextTurn": "Next turn",
  "app.ledger.nextTurnSpoken": " next turn",
  "app.ledger.noChange": "Nothing changes the roll.",
  "app.ledger.dieModifiers": "Die modifiers",
  "app.ledger.total": "Total",
  "app.chip.detail": "{resource} detail",
  "app.chip.now": "{resource}: {now} {dot} {next} next turn",
  "app.chip.close": "Close",
  "app.chip.spend": "This turn's Build and Recruit orders spend {spent} of the {held}{inFull} you hold.",
  "app.chip.hold": "You hold {held}{inFull}.",
  "app.chip.others": "Other factions",
  "app.chip.hidden": "hidden",
  "app.chip.recon": "{amount} (recon)",
  "app.ledger.contested": " {amount} contested",
  "app.ledger.districtsHeld": "{held}/{of} held",
  "app.ledger.raids": "Raids",
  "app.ledger.raidsNote": "cut for a turn",
  "app.ledger.carried": "Carried over",
  "app.ledger.carriedNote": "fractions of a point",
  "app.ledger.builds": "Builds under way",
  "app.ledger.buildsNone": "none",
  "app.ledger.buildsPaid": "paid when ordered",
  "app.ledger.replenish": "Replenish",
  "app.ledger.replenishNote":
    "{count, plural, =0 {none planned} one {# unit, planned this turn} other {# units, planned this turn}}",
  "app.ledger.upkeep": "Upkeep",
  "app.ledger.upkeepNone": "none in this scenario",
  "app.ledger.upkeepNote": "{count, plural, =0 {none} one {# unit} other {# units}}",
  "app.ledger.upkeepLine": "{type}, {count} at {amount}"
} as const);
