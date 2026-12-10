import { addMessages } from "../index";

/** Installing the app on a device, the note after an update, and turn notifications. */
export const pwa = addMessages({
  "pwa.install": "Install the app",
  "pwa.installShort": "Install",
  "pwa.ios.title.iphone": "Install on iPhone",
  "pwa.ios.title.ipad": "Install on iPad",
  "pwa.ios.step1": "Tap Share",
  "pwa.ios.step2": "Choose Add to Home Screen.",
  "pwa.ios.note": "Installed, the game runs full screen with no browser bars.",
  "pwa.ios.close": "Close",
  "pwa.push.enable": "Turn notifications on",
  "pwa.push.disable": "Turn notifications off",
  "pwa.push.install": "To get notifications on iPhone or iPad, add the game to your Home Screen first.",
  "pwa.push.denied": "Notifications are blocked. Allow them in your browser settings.",
  "pwa.push.failed": "Notifications could not be turned on. Try again.",
  "pwa.updated": "New version. The game was updated since you last played."
});
