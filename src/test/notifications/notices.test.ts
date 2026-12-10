// The notification shelf's words: every notice code reads from a catalog, or from the detail it carries.
import { describe, expect, it } from "vitest";
import { t } from "../../main/i18n";
import "../../main/i18n/en/hostRefusals";
import { noticeActionText, noticeText } from "../../main/notifications/notices";
import { hostRefusalText } from "../../main/presentation/words/hostRefusals";

describe("notices", () => {
  it("word each code", () => {
    const say = (notice: Parameters<typeof noticeText>[0]): string => noticeText(notice, undefined);
    expect(say({ code: "app-updated" })).toBe(t("pwa.updated"));
    expect(say({ code: "map-failed" })).toBe(t("home.notice.mapFailed"));
    // The loader's own message is kept for the record, never shown.
    expect(say({ code: "map-failed", detail: "Offline." })).toBe(t("home.notice.mapFailed"));
    expect(say({ code: "music-on" })).toBe(t("home.notice.musicOn"));
    expect(say({ code: "packages-invalid" })).toBe(t("home.notice.packagesInvalid"));
    expect(say({ code: "renderer-fallback", reason: "no-webgl" })).toBe(t("home.notice.noWebgl"));
    expect(say({ code: "renderer-fallback", reason: "textures" })).toBe(t("home.notice.texturesFailed"));
    expect(say({ code: "renderer-fallback", reason: "interrupted" })).toBe(t("home.notice.terrainInterrupted"));
    expect(say({ code: "screen-failed" })).toBe(t("home.notice.screenFailed"));
    expect(noticeActionText("mute-music")).toBe(t("home.notice.muteMusic"));
  });

  it("word a refused command in the game's words, once the game has handed them over", () => {
    const refused = { code: "host-refused", refusal: { code: "turn-ended" } } as const;
    expect(noticeText(refused, hostRefusalText)).toBe(t("hostRefusals.turnEnded"));
    expect(noticeText(refused, undefined)).toBe(t("home.notice.actionFailed"));
    expect(noticeText({ code: "host-refused", refusal: { code: "not-your-seat" } }, hostRefusalText)).toBe(
      t("home.notice.actionFailed")
    );
  });
});
