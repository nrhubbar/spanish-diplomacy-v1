import { t } from "../../i18n";
import "../../i18n/en/hostRefusals";

/** A command the game's host turned down: its code, whether an online game said it, and why a stopped game stopped. */
export interface HostRefusal {
  readonly code: string;
  readonly online?: boolean;
  readonly reason?: string;
}

type Words = (refusal: Omit<HostRefusal, "online">) => string | undefined;
let onlineWords: Words | undefined;
/** The online game's wording joins when the remote chunk loads, so a local game never carries it. */
export function registerOnlineWords(words: Words): void {
  onlineWords = words;
}

/**
 * What a player is told when the host refuses a command they could not have known to avoid.
 * Other refusals have no line: `bad-orders` is worded by the planning card, and the rest are
 * the host's business (a command a screen cannot send). Online games add their own: the network,
 * the clock, a paused game. `reason` is why a stopped game stopped. The online words live in the remote
 * chunk (`i18n/en/remote`, loaded with it), so a local game never carries them.
 */
export function hostRefusalText(refusal: HostRefusal): string | undefined {
  // An online game says what happened in its own words, which come with the remote chunk (`registerOnlineWords`).
  if (refusal.online === true && onlineWords !== undefined) return onlineWords(refusal);
  switch (refusal.code) {
    case "cannot-pause":
      return t("hostRefusals.cannotPause");
    case "stale-revision":
    case "wrong-revision":
      return t("hostRefusals.staleRevision");
    case "turn-ended":
      return t("hostRefusals.turnEnded");
    case "version-mismatch":
      return t("hostRefusals.versionMismatch");
    case "wrong-turn":
      return t("hostRefusals.wrongTurn");
    default:
      return undefined;
  }
}
