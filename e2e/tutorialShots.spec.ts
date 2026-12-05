import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { cardHost, openFold, unitsSection } from "./turn";

// Review captures of the guided first turn (tag @capture, so `npm run test:e2e` skips them):
// every step at 390 Standard, 390 Large and 320, and two at 1440, into build/shots/tutorial/.

const displayKey = "spanish-diplomacy.display.v1";
const out = "build/shots/tutorial";

const settings = [
  { height: 844, label: "390-standard", size: "standard", width: 390 },
  { height: 844, label: "390-large", size: "large", width: 390 },
  { height: 640, label: "320-standard", size: "standard", width: 320 },
  { height: 900, label: "1440", size: "standard", width: 1440 }
] as const;

const line = (page: Page) => page.locator(".guide-line .guide-title");

for (const setting of settings) {
  test.describe(`@capture tutorial ${setting.label}`, () => {
    test.use({ deviceScaleFactor: 1, hasTouch: setting.width < 900, isMobile: setting.width < 900, viewport: { height: setting.height, width: setting.width } });

    test(`@capture the steps at ${setting.label}`, async ({ page }) => {
      mkdirSync(out, { recursive: true });
      await page.addInitScript(([key, size]) => { window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size })); }, [displayKey, setting.size] as const);
      const shot = async (name: string): Promise<void> => {
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${out}/${setting.label}-${name}.png` });
      };
      await page.goto("./");
      await expect(page.getByRole("button", { exact: true, name: "Show me how" })).toBeVisible();
      await shot("00-start");
      await page.getByRole("button", { exact: true, name: "Show me how" }).click();
      await expect(page.locator(".map-vector")).toBeVisible();
      await expect(line(page)).toHaveText("Tap Madrid.");
      await shot("01-open");
      await page.locator('.map-marker[data-territory-id="madrid"]').click();
      await expect(line(page)).toHaveText("Tick your units.");
      await shot("02-tick");
      await unitsSection(cardHost(page)).locator("> summary").click();
      await shot("02b-tick-all");
      await cardHost(page).locator(".tick-all").click();
      await expect(line(page)).toHaveText("Attack Castilla y León.");
      await shot("03-attack-move");
      await cardHost(page).getByRole("button", { exact: true, name: "Move or attack" }).click();
      await shot("03b-attack-pick");
      await cardHost(page).locator(".pick-list").getByRole("button", { name: /^Castilla y León\b/ }).first().click();
      await expect(line(page)).toHaveText("Recruit at Madrid.");
      await shot("04-recruit-place");
      await page.locator("body").press("Escape");
      // The card closed: the ring is on the place again.
      await shot("04b-recruit-closed");
      await page.locator('.map-marker[data-territory-id="madrid"]').click();
      await shot("04c-recruit-fold");
      await openFold(page, "recruit");
      await shot("04d-recruit-plus");
      await cardHost(page).locator('details[data-section="recruit"] .buy-type:not([data-greyed="true"]) .step-button:last-child').first().click();
      await expect(line(page)).toHaveText("End your turn.");
      await shot("05-end");
      await page.getByRole("button", { exact: true, name: "End turn" }).click();
      await expect(line(page)).toHaveText("Send your orders.");
      await shot("05b-send");
      await page.getByRole("complementary", { exact: true, name: "Orders" }).getByRole("button", { exact: true, name: "Send orders" }).click();
      await expect(line(page)).toHaveText("Open a battle.");
      await shot("06-report");
      await page.locator(".report-battle-list summary").first().click();
      await shot("06b-battle-open");
    });
  });
}

for (const setting of settings) {
  test.describe(`@capture start ${setting.label}`, () => {
    test.use({ deviceScaleFactor: 1, hasTouch: setting.width < 900, isMobile: setting.width < 900, viewport: { height: setting.height, width: setting.width } });

    test(`@capture the Start screen at ${setting.label}, first time and after the guide`, async ({ page }) => {
      mkdirSync(out, { recursive: true });
      await page.addInitScript(([key, size]) => { window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size })); }, [displayKey, setting.size] as const);
      await page.goto("./");
      await expect(page.getByRole("button", { exact: true, name: "Show me how" })).toBeVisible();
      await page.screenshot({ path: `${out}/${setting.label}-start-first.png` });
      await page.evaluate(() => { window.localStorage.setItem("hegemony.tutorial", "finished"); });
      await page.reload();
      await expect(page.getByRole("button", { exact: true, name: "Create game" })).toBeVisible();
      await expect(page.getByRole("button", { exact: true, name: "Show me how" })).toHaveCount(0);
      await page.screenshot({ path: `${out}/${setting.label}-start-after.png` });
    });
  });
}
