import { t } from "../i18n";
import "../i18n/en/hostRefusals";
import "../i18n/en/online";
import "../i18n/en/remote";
import { registerOnlineWords } from "../presentation/words/hostRefusals";

/** What an online game says for every code it can answer with; no code ever reaches the screen. */
export function onlineRefusalText(refusal: { readonly code: string; readonly reason?: string }): string | undefined {
  switch (refusal.code) {
    case "bad-response":
      return t("remote.badResponse");
    case "busy":
      return t("remote.busy");
    case "deadline-passed":
      return t("remote.deadlinePassed");
    case "chat-limit":
      return t("remote.chatLimit");
    case "draft-limit":
      return t("remote.draftLimit");
    case "game-ended":
      return t("remote.gameEnded");
    case "game-stopped":
      return refusal.reason === "host"
        ? t("remote.gameStopped.host")
        : refusal.reason === "idle"
          ? t("remote.gameStopped.idle")
          : refusal.reason === "needs-version"
            ? t("remote.gameStopped.needsVersion")
            : refusal.reason === "too-large"
              ? t("remote.gameStopped.tooLarge")
              : t("remote.gameStopped.plain");
    case "game-stuck":
      return t("online.refusal.stuck");
    case "setting-up":
      return t("online.refusal.settingUp");
    case "in-lobby":
      return t("remote.notStarted");
    case "internal":
      return t("remote.internal");
    case "malformed":
      return t("remote.malformed");
    case "name-blocked":
      return t("online.name.blocked");
    case "name-invalid":
      return t("online.name.invalid");
    case "name-taken":
      return t("online.name.taken");
    case "network":
      return t("remote.network");
    case "no-request":
      return t("remote.noRequest");
    case "not-host":
      return t("remote.notHost");
    case "not-lobby":
      return t("remote.notLobby");
    case "not-ready":
      return t("remote.notReady");
    case "not-started":
      return t("remote.notStarted");
    case "not-your-seat":
      return t("remote.notYourSeat");
    case "orders-changed":
      return t("remote.ordersChanged");
    case "request-pending":
      return t("remote.requestPending");
    case "seat-taken":
      return t("remote.seatTaken");
    case "signed-out":
      return t("remote.signedOut");
    case "unknown-action":
      return t("remote.unknownAction");
    case "unknown-game":
      return t("remote.unknownGame");
    case "unknown-seat":
      return t("remote.unknownSeat");
    case "cannot-pause":
      return t("hostRefusals.cannotPause");
    case "stale-revision":
    case "wrong-revision":
      return t("hostRefusals.staleRevision");
    case "too-many-changes":
      return t("remote.tooManyChanges");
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

registerOnlineWords(onlineRefusalText);
