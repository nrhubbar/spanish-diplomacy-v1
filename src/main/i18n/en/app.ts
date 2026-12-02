import { addMessages } from "../index";

/**
 * The screens around a game: start, setup, settings, credits, hand-off, the briefing, the error
 * screen, notices, and the top bar's timer and treasury chips. Loaded at start.
 */
export const app = addMessages({
  "app.loadingMap": "Loading the map",
  "app.back": "Back",
  "app.settings": "Settings",
  "app.credits": "Credits",

  "app.error.kicker": "Unexpected error",
  "app.error.title": "This screen could not be shown",
  "app.error.copy": "The details are in the notices. Returning home starts over.",
  "app.error.home": "Return home",

  "app.start.kicker": "Simultaneous-orders campaign",
  "app.start.title": "Spanish Diplomacy",
  "app.start.copy": "Orders are secret, and every side moves at once. Play people at this device, or the computer.",
  "app.start.create": "Create game",

  "app.setup.kicker": "New campaign {dot} {scenario}",
  "app.setup.title": "Choose the players",
  "app.setup.scenario": "Scenario",
  "app.setup.seed": "Game seed (optional)",
  "app.setup.seedHint": "The same seed gives the same dice. Leave it empty for a secret one, shown at the end.",
  "app.setup.copy": "Give each side to a player at this device or to the computer.",
  "app.setup.player": "Player",
  "app.setup.start": "Start campaign",

  "app.timer.legend": "Turn timer",
  "app.timer.online": "{time} {dot} online",
  "app.timer.hint": "Each clock runs only while its player plans. Turn 1 gets double time. When time runs out, the orders given so far go in.",
  "app.timer.left": "Time left to plan: {time}",
  "app.timer.pause": "Pause the turn timer",
  "app.timer.paused": "Paused",
  "app.timer.resume": "Resume",
  "app.timer.pauseCopy": "{time} left to plan. The clock waits until you resume.",

  "app.settingsScreen.kicker": "Game settings",
  "app.settingsScreen.copy": "Motion and contrast follow your device's settings.",
  "app.settingsScreen.sound": "Sound",
  "app.settingsScreen.savingData": "Data saver is on, so music starts off. Unmute it to play.",
  "app.settingsScreen.resetSound": "Reset sound",
  "app.settingsScreen.mapControls": "Map controls",
  "app.settingsScreen.sources": "{scenario} sources",
  "app.settingsScreen.mapSources": "{scenario}: map sources",
  "app.settingsScreen.source": "Source",
  "app.sound.mute": "Mute",
  "app.sound.unmute": "Unmute",
  "app.sound.muteChannel": "Mute {channel}",
  "app.sound.unmuteChannel": "Unmute {channel}",

  "app.credits.kicker": "With thanks",

  "app.handoff.title": "Pass to {side}",
  "app.handoff.first": "When the {side} player has the device, begin planning.",
  "app.handoff.next": "{from} has submitted its orders. Pass the device to the {side} player.",
  "app.handoff.continue": "Continue to {side}",

  "app.briefing.objective": "Objective",
  "app.briefing.progress": "Victory progress",
  "app.briefing.report": "Intelligence report",
  "app.briefing.territories": "Territories",
  "app.briefing.cities": "Cities",
  "app.briefing.standing": "{held} held, {needed} of {total} needed",
  "app.briefing.meter": "{label}: {standing}",
  "app.briefing.meterValue": ": {standing}",

  "app.notices": "Notifications",
  "app.notice.error": "Error",
  "app.notice.info": "Info",
  "app.notice.warning": "Warning",
  "app.notice.dismiss": "Dismiss",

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
  "app.chip.others": "Other sides",
  "app.chip.hidden": "hidden",
  "app.chip.recon": "{amount} (recon)",
  "app.ledger.contested": " {amount} contested"
} as const);
