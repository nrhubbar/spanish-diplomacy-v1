import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { cardHost, openUnits, selectTerritory, startGame, unitsSection } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/card";

// The phone-space check (tag @density, not part of `npm run test:e2e`; run `npm run e2e:density`).
// The owner's rule: the place card on a phone shows about 4.5 rows, about 3.75 at Large text, so
// every card layout is judged by how many unit rows it shows without scrolling. It measures three
// settings, saves a screenshot and the figures of each to build/e2e/density/, and fails when the
// rows in view drop below the floor the compact Units pass reached.

const displayKey = "spanish-diplomacy.display.v1";
const out = "build/e2e/density";

const settings = [
  { floor: 4, height: 844, label: "390-standard", size: "standard", width: 390 },
  { floor: 3, height: 844, label: "390-large", size: "large", width: 390 },
  { floor: 2, height: 640, label: "320-standard", size: "standard", width: 320 }
] as const;

interface Figures {
  readonly clipped: readonly string[];
  readonly paneHeight: number;
  readonly rowsInView: number;
  readonly smallTargets: readonly string[];
}

/** Scrolls the card so the Units section's top is at the card's top, then measures what shows. */
async function measure(page: Page): Promise<Figures> {
  return page.evaluate(() => {
    const body = document.querySelector(".card-host .card-body");
    const host = document.querySelector(".card-host");
    const units = document.querySelector('.card-host details[data-section="units"]');
    if (body === null || host === null) return { clipped: [], paneHeight: 0, rowsInView: 0, smallTargets: [] };
    if (units !== null) body.scrollTop += units.getBoundingClientRect().top - body.getBoundingClientRect().top;
    const view = body.getBoundingClientRect();
    const rows = Array.from(body.querySelectorAll(".unit-row")).filter((row) => {
      const box = row.getBoundingClientRect();
      return box.height > 0 && box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
    });
    const name = (el: Element): string => (el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 40);
    // Text for screen readers only (`.visually-hidden`, a 1 px clipped box) is meant to be invisible.
    const shown = (el: Element): boolean =>
      el.closest(".visually-hidden") === null && el.getBoundingClientRect().width > 1;
    const clipped = Array.from(body.querySelectorAll("*"))
      .filter(
        (el) =>
          el instanceof HTMLElement &&
          shown(el) &&
          el.children.length === 0 &&
          el.scrollWidth > el.clientWidth + 1 &&
          getComputedStyle(el).overflow !== "visible"
      )
      .map(name);
    // A tick box inside a label is hit anywhere on the label (a unit row), so the label is the target.
    const target = (el: Element): Element => (el instanceof HTMLInputElement ? (el.closest("label") ?? el) : el);
    const smallTargets = Array.from(body.querySelectorAll("button, a[href], input, select, summary"))
      .filter((el) => {
        const box = target(el).getBoundingClientRect();
        return shown(el) && (box.width < 44 || box.height < 44);
      })
      .map((el) => {
        const box = target(el).getBoundingClientRect();
        return `${name(el)} (${Math.round(box.width)}×${Math.round(box.height)})`;
      });
    return {
      clipped,
      paneHeight: Math.round(host.getBoundingClientRect().height),
      rowsInView: rows.length,
      smallTargets
    };
  });
}

for (const setting of settings) {
  test.describe(`@density ${setting.label}`, () => {
    test.use({
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
      viewport: { height: setting.height, width: setting.width }
    });

    test.beforeEach(async ({ browserName, page }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
        },
        [displayKey, setting.size] as const
      );
    });

    test(`@density Madrid's Units show at least ${setting.floor} rows at ${setting.label}`, async ({ page }) => {
      await startGame(page);
      await selectTerritory(page, "madrid", { units: false });
      // Units starts closed (units-fold): the rows are measured with it opened.
      await expect(unitsSection(cardHost(page))).not.toHaveAttribute("open", "");
      await openUnits(page);
      await expect(unitsSection(cardHost(page)).getByRole("region", { name: /^No order yet/ })).toBeVisible();
      const figures = await measure(page);
      mkdirSync(out, { recursive: true });
      await page.screenshot({ path: `${out}/${setting.label}-madrid.png` });
      writeFileSync(`${out}/${setting.label}-madrid.json`, JSON.stringify(figures, null, 2));
      expect(figures.clipped, "text cut off in the card").toEqual([]);
      expect(figures.rowsInView, `unit rows in view (pane ${figures.paneHeight}px)`).toBeGreaterThanOrEqual(
        setting.floor
      );
    });

    test(`@density an enemy place's Invade card at ${setting.label}`, async ({ page }) => {
      await startGame(page);
      await selectTerritory(page, "castilla-y-leon");
      await expect(
        cardHost(page).getByRole("heading", { name: t("card.titleInvade", { place: "Castilla y León" }) })
      ).toBeVisible();
      const figures = await measure(page);
      mkdirSync(out, { recursive: true });
      await page.screenshot({ path: `${out}/${setting.label}-invade.png` });
      writeFileSync(`${out}/${setting.label}-invade.json`, JSON.stringify(figures, null, 2));
      expect(figures.clipped, "text cut off in the card").toEqual([]);
    });

    test(`@density a sea zone's card at ${setting.label}`, async ({ page }) => {
      await startGame(page, "Europe, September 1805");
      await selectTerritory(page, "sea-gibraltar", { units: false });
      await expect(cardHost(page).locator(".card-header h2")).toHaveText("Strait of Gibraltar"); // wording-ok: zone name from the scenario
      const figures = await measure(page);
      mkdirSync(out, { recursive: true });
      await page.screenshot({ path: `${out}/${setting.label}-sea.png` });
      writeFileSync(`${out}/${setting.label}-sea.json`, JSON.stringify(figures, null, 2));
      expect(figures.clipped, "text cut off in the card").toEqual([]);
    });
  });
}
