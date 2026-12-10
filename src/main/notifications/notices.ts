import { t } from "../i18n";
import "../i18n/en/home";
import "../i18n/en/pwa";
import type { HostRefusal, Notice, NoticeAction } from "../state/notificationSlice";

/** How the game words a refused command; handed over when the game loads (`GameParts.refusalText`). */
export type RefusalWords = (refusal: HostRefusal) => string | undefined;

/**
 * A notice in words, drawn by the shelf. The shell's own notices read from the shell's catalogs; a
 * refused command reads in the game's words, which load with the game, as only a loaded game can
 * be refused. An action's `detail` is an error's own message, shown as it is.
 */
export function noticeText(notice: Notice, refusalText: RefusalWords | undefined): string {
  switch (notice.code) {
    case "action-failed":
      return notice.detail ?? t("home.notice.actionFailed");
    case "app-updated":
      return t("pwa.updated");
    case "host-refused":
      return refusalText?.(notice.refusal) ?? t("home.notice.actionFailed");
    case "map-failed":
      return t("home.notice.mapFailed");
    case "music-on":
      return t("home.notice.musicOn");
    case "packages-invalid":
      return t("home.notice.packagesInvalid");
    case "renderer-fallback":
      return t(fallbackKeys[notice.reason]);
    case "screen-failed":
      return t("home.notice.screenFailed");
  }
}

const fallbackKeys = {
  interrupted: "home.notice.terrainInterrupted",
  "no-webgl": "home.notice.noWebgl",
  textures: "home.notice.texturesFailed"
} as const;

const actionKeys = { "mute-music": "home.notice.muteMusic" } as const;

export function noticeActionText(action: NoticeAction): string {
  return t(actionKeys[action]);
}
