import { type MessageKey, t } from "../../../i18n";
import "../../../i18n/en/online";

/** "12:05" under an hour, "3 h 20 min" under a day, "2 d 5 h" beyond: how long until a turn is due. */
/** `compact`: "1d 23h" for the top bar, where room is short. */
export function timeLeftText(ms: number, compact = false): string {
  if (compact) return timeLeftText(ms).replace(/(\d) (d|h|min)\b/gu, "$1$2");
  if (ms <= 0) return t("online.time.up");
  const minutes = Math.floor(ms / 60_000);
  if (ms < 3_600_000) {
    const seconds = Math.ceil((ms - minutes * 60_000) / 1000);
    const whole = seconds === 60 ? { minutes: minutes + 1, seconds: 0 } : { minutes, seconds };
    return t("online.time.clock", { minutes: whole.minutes, seconds: String(whole.seconds).padStart(2, "0") });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("online.time.hours", { hours, minutes: minutes % 60 });
  return t("online.time.days", { days: Math.floor(hours / 24), hours: hours % 24 });
}

const timerKeys: Readonly<Record<number, MessageKey>> = {
  0: "online.timer.0",
  10: "online.timer.10",
  30: "online.timer.30",
  1440: "online.timer.1440",
  4320: "online.timer.4320"
};

/** The words for a turn's time: "No timer", "30 minutes"; a number the choices do not have reads in minutes. */
export function timerWords(minutes: number): string {
  const key = timerKeys[minutes];
  return key === undefined ? `${String(minutes)} min` : t(key);
}
