import { t } from "../../../i18n";
import "../../../i18n/en/online";
import "../../../i18n/en/onlineMore";
import { timerWords } from "./time";

/** A length of time in plain words: "20 minutes", "1 hour", "48 hours", "6 days". */
function durationWords(minutes: number): string {
  if (minutes < 60) return t("onlineMore.dur.minutes", { n: minutes });
  if (minutes < 1440)
    return minutes === 60 ? t("onlineMore.dur.hour") : t("onlineMore.dur.hours", { n: Math.round(minutes / 60) });
  return minutes % 1440 === 0 && minutes < 2880 * 2
    ? t("onlineMore.dur.hours", { n: minutes / 60 })
    : t("onlineMore.dur.days", { n: Math.round(minutes / 1440) });
}

/**
 * What the lobby tells of the time for turns. The server gives turn 1 twice the time (`planningBudgetMs`),
 * so the first turn is named: "20 minutes for the first turn, then 10 minutes". No timer says "No timer".
 */
export function turnTimeWords(minutes: number): string {
  if (minutes === 0) return t("online.game.noDeadline");
  return t("onlineMore.lobby.timerFirst", { first: durationWords(minutes * 2), timer: timerWords(minutes) });
}
