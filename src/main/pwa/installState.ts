/** What the Install button can do right now. */
export type InstallState = "unavailable" | "promptable" | "ios-instructions" | "installed";

/** What the platform tells us. */
export interface InstallFacts {
  /** The browser's own install prompt was captured (Chromium's `beforeinstallprompt`). */
  readonly promptCaptured: boolean;
  /** Running as an installed app (display-mode standalone, or iOS `navigator.standalone`). */
  readonly standalone: boolean;
  /** The browser said the app was installed during this visit (`appinstalled`). */
  readonly justInstalled: boolean;
  /** iPhone or iPad: no prompt exists, so the player is shown the two steps. */
  readonly ios: boolean;
}

/** Pure: the button's state from the facts. Installed wins, then a captured prompt, then iOS. */
export function installState(facts: InstallFacts): InstallState {
  if (facts.standalone || facts.justInstalled) return "installed";
  if (facts.promptCaptured) return "promptable";
  if (facts.ios) return "ios-instructions";
  return "unavailable";
}

/** iPhone, iPad, and iPadOS (which reports as a Mac with a touch screen). */
export function isIos(userAgent: string, platform: string, touchPoints: number): boolean {
  return /iPad|iPhone|iPod/u.test(userAgent) || (platform === "MacIntel" && touchPoints > 1);
}

/** Which Apple device the steps are for: an iPad (including iPadOS posing as a Mac), else an iPhone. */
export function iosDevice(userAgent: string, platform: string): "ipad" | "iphone" {
  return /iPad/u.test(userAgent) || platform === "MacIntel" ? "ipad" : "iphone";
}
