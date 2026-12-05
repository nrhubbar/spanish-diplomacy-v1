import { addMessages } from "../index";

/**
 * The first screens' words: start, settings, credits, sound controls, notices, the error screen
 * and the loading note. Loaded at start; the game's words (`app`, `card`, `report`...) load with
 * the game.
 */
export const home = addMessages({
  "home.back": "Back",
  "home.settings": "Settings",
  "home.credits": "Credits",
  "home.error.kicker": "Unexpected error",
  "home.error.title": "This screen could not be shown",
  "home.error.copy": "The details are in the notices. Returning home starts over.",
  "home.error.home": "Return home",
  "home.start.kicker": "Everyone moves at once",
  "home.start.copy": "Orders are secret, and every side moves at once. Play people at this device, or the computer.",
  "home.start.create": "Create game",
  "home.start.guide": "Show me how",
  "home.start.online": "Play online",
  "home.settingsScreen.kicker": "Game settings",
  "home.settingsScreen.copy": "Motion and contrast follow your device's settings.",
  "home.settingsScreen.sound": "Sound",
  "home.settingsScreen.savingData": "Data saver is on, so music starts off. Unmute it to play.",
  "home.settingsScreen.resetSound": "Reset sound",
  "home.settingsScreen.mapControls": "Map controls",
  "home.settingsScreen.sources": "{scenario} sources",
  "home.settingsScreen.mapSources": "{scenario}: map sources",
  "home.settingsScreen.source": "Source",
  "home.sound.mute": "Mute",
  "home.sound.unmute": "Unmute",
  "home.sound.muteChannel": "Mute {channel}",
  "home.sound.unmuteChannel": "Unmute {channel}",
  "home.credits.kicker": "With thanks",
  "home.notices": "Notifications",
  "home.notice.error": "Error",
  "home.notice.info": "Info",
  "home.notice.warning": "Warning",
  "home.notice.dismiss": "Dismiss",

  "home.loading.board": "Setting up the board.",
  "home.loading.failed": "The game could not be loaded. Check your connection.",
  "home.loading.retry": "Try again",
  "home.loading.reload": "Reload"
} as const);
