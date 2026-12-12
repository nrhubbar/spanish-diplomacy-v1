import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { cardHost, startGame, topBar } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/diplomacyScreen";

// World's tabs (world-tabs): opened from the top bar, switched by tap and by keyboard, shot at
// four sizes into build/shots/world-tabs/ (not committed).

const displayKey = "spanish-diplomacy.display.v1";
const out = "build/shots/world-tabs";

const settings = [
  { height: 844, label: "390-standard", mobile: true, size: "standard", width: 390 },
  { height: 844, label: "390-large", mobile: true, size: "large", width: 390 },
  { height: 640, label: "320x640", mobile: true, size: "standard", width: 320 },
  { height: 900, label: "1440x900", mobile: false, size: "standard", width: 1440 }
] as const;

async function openWorld(page: Page): Promise<void> {
  await topBar(page).getByRole("button", { name: /World/ }).click();
  await expect(cardHost(page).getByRole("tablist", { name: "World views" })).toBeVisible();
}

for (const setting of settings) {
  test.describe(`world tabs at ${setting.label}`, () => {
    test.use({
      deviceScaleFactor: 2,
      hasTouch: setting.mobile,
      isMobile: setting.mobile,
      viewport: { height: setting.height, width: setting.width }
    });

    test(`switch by tap and by keyboard at ${setting.label}`, async ({ browserName, page }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
        },
        [displayKey, setting.size] as const
      );
      await startGame(page, "Europe, September 1805");
      await openWorld(page);
      mkdirSync(out, { recursive: true });
      const tab = (name: string) => cardHost(page).getByRole("tab", { exact: true, name });
      // A game with no Manifest block has no Manifest tab (Standing opens); one with a block opens on Manifest.
      const manifest = (await tab("Manifest").count()) > 0;
      const tabs = manifest ? 3 : 2;
      await expect(tab(manifest ? "Manifest" : "Standing")).toHaveAttribute("aria-selected", "true");
      if (manifest) await tab("Standing").click();
      await page.screenshot({ path: `${out}/${setting.label}-standing.png` });
      // The strip: three tabs on one row, each at least the tap size, nothing cut off.
      const fit = await page.evaluate(() =>
        Array.from(document.querySelectorAll(".world-tab")).map((el) => {
          const box = el.getBoundingClientRect();
          return {
            clipped: el.scrollWidth > el.clientWidth + 1,
            height: Math.round(box.height),
            top: Math.round(box.top),
            width: Math.round(box.width)
          };
        })
      );
      expect(fit.map((each) => each.clipped)).toEqual(Array.from({ length: tabs }, () => false));
      expect(new Set(fit.map((each) => each.top)).size).toBe(1);
      for (const each of fit)
        expect(each.height).toBeGreaterThanOrEqual(setting.mobile ? (setting.size === "large" ? 64 : 56) : 44);
      // Tap.
      if (manifest) {
        await tab("Manifest").click();
        await expect(cardHost(page).getByRole("group", { name: /^Manifest/ })).toBeVisible();
        await page.screenshot({ path: `${out}/${setting.label}-manifest.png` });
      }
      await tab("Diplomacy").click();
      await expect(
        cardHost(page).getByRole("heading", { exact: true, name: t("diplomacyScreen.sidesHeading") })
      ).toBeVisible();
      await page.screenshot({ path: `${out}/${setting.label}-diplomacy.png` });
      // Keyboard: arrows select and move focus; Home and End jump.
      await tab("Diplomacy").focus();
      await page.keyboard.press("ArrowRight");
      await expect(tab("Standing")).toBeFocused();
      await expect(tab("Standing")).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Home");
      await expect(tab(manifest ? "Manifest" : "Diplomacy")).toBeFocused();
      await page.keyboard.press("End");
      await expect(tab("Standing")).toBeFocused();
      // Remembered: close and reopen World.
      await tab("Diplomacy").click();
      await cardHost(page).getByRole("button", { name: "Close" }).click();
      await openWorld(page);
      await expect(tab("Diplomacy")).toHaveAttribute("aria-selected", "true");
      // Rows of Standing in view (Europe's 22 sides): reported by the density run.
      await tab("Standing").click();
      const rows = await page.evaluate(() => {
        const body = document.querySelector(".card-host .card-body")!;
        const view = body.getBoundingClientRect();
        const lis = Array.from(body.querySelectorAll(".score-list li"));
        const last = lis
          .filter((li) => li.getBoundingClientRect().top < view.bottom)
          .at(-1)!
          .getBoundingClientRect();
        const full = lis.filter((li) => {
          const box = li.getBoundingClientRect();
          return box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
        }).length;
        return +(full + (last.bottom > view.bottom + 1 ? (view.bottom - last.top) / last.height : 0)).toFixed(2);
      });
      console.log("ROWS", setting.label, rows);
    });
  });
}
