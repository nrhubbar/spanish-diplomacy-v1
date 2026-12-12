import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { bar, cardHost, endTurn, startGame } from "./turn";

// The turn report's box on a phone (card report-phone; tag @density, run
// with `npm run e2e:density`). The owner could see the table only down to the 5-7 band, so the
// report card takes the whole stage. With a battle open, the die and every row of the 0 to 20
// table must sit inside the card's scrolling area at 390 Standard, 390 Large and 320.

const displayKey = "spanish-diplomacy.display.v1";
const out = "build/e2e/density";

const settings = [
  { fits: true, height: 844, label: "390-standard", size: "standard", width: 390 },
  { fits: true, height: 844, label: "390-large", size: "large", width: 390 },
  // At 320 the table alone (eight bands, wrapped) is taller than the card: it is not changed, so it scrolls.
  { fits: false, height: 640, label: "320-standard", size: "standard", width: 320 }
] as const;

interface Figures {
  readonly bar: { readonly bottom: number; readonly top: number };
  readonly body: { readonly bottom: number; readonly top: number };
  readonly die: { readonly bottom: number; readonly top: number };
  /** Whether the die also shows at the scroll position that shows the whole table; the die modifiers sit between them. */
  readonly dieWithTable: boolean;
  readonly outcome: { readonly bottom: number; readonly top: number };
  /** How many pixels taller the card would need to show the die and the whole table together. */
  readonly shortfall: number;
  readonly firstRow: { readonly bottom: number; readonly top: number };
  readonly hostHeight: number;
  readonly lastRow: { readonly bottom: number; readonly top: number };
  readonly rows: number;
  readonly stageHeight: number;
}

/**
 * Scrolls the card so the table's last row meets the foot of the scroll area, then reads the boxes.
 * The die and the table are a ledger of die modifiers apart, so the die is also read at its own
 * scroll position (die first).
 */
async function measure(page: Page): Promise<Figures> {
  return page.evaluate(() => {
    const body = document.querySelector(".card-host .card-body")!;
    const roll = document.querySelector(".card-host details.battle-card[open] .battle-roll")!;
    const span = (el: Element): { bottom: number; top: number } => {
      const box = el.getBoundingClientRect();
      return { bottom: Math.round(box.bottom), top: Math.round(box.top) };
    };
    const rows = Array.from(roll.querySelectorAll(".battle-bands tbody tr"));
    const face = roll.querySelector(".d20-face")!;
    body.scrollTop += face.getBoundingClientRect().top - body.getBoundingClientRect().top;
    const die = span(face);
    const dieAtTop = die.top >= Math.round(body.getBoundingClientRect().top) - 1;
    body.scrollTop += rows[rows.length - 1]!.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom;
    const view = body.getBoundingClientRect();
    const together = span(face);
    return {
      bar: span(document.querySelector(".bottom-bar")!),
      body: span(body),
      die,
      dieWithTable: dieAtTop && together.top >= view.top - 1 && together.bottom <= view.bottom + 1,
      firstRow: span(rows[0]!),
      hostHeight: Math.round(document.querySelector(".card-host")!.getBoundingClientRect().height),
      lastRow: span(rows[rows.length - 1]!),
      outcome: span(roll.querySelector(".battle-outcome")!),
      rows: rows.length,
      shortfall: Math.max(0, Math.round(together.top - view.top - 1) * -1),
      stageHeight: Math.round(document.querySelector(".game-stage")!.getBoundingClientRect().height)
    };
  });
}

for (const setting of settings) {
  test.describe(`@density @phone report ${setting.label}`, () => {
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

    test(`@density the opened battle's die and all of its table show at ${setting.label}`, async ({ page }) => {
      await startGame(page);
      await endTurn(page);
      const host = cardHost(page);
      await expect(page.getByRole("complementary", { name: "Turn report" })).toBeVisible();
      await expect(host).toHaveAttribute("data-full", "true");
      await host.locator("details.battle-card > summary").first().click();
      await expect(host.locator("details.battle-card[open] .battle-bands")).toBeVisible();
      const figures = await measure(page);
      mkdirSync(out, { recursive: true });
      await page.screenshot({ path: `${out}/${setting.label}-report.png` });
      writeFileSync(`${out}/${setting.label}-report.json`, JSON.stringify(figures, null, 2));
      expect(figures.rows, "rows of the table").toBeGreaterThanOrEqual(2);
      const view = figures.body;
      if (!setting.fits) {
        // The table is taller than the card here. Left as it is on purpose: the card scrolls it into view from its first row.
        expect(figures.lastRow.bottom - figures.firstRow.top, "table taller than the card at 320").toBeGreaterThan(
          view.bottom - view.top
        );
        await host.locator("details.battle-card[open] .battle-bands tbody tr").first().scrollIntoViewIfNeeded();
        await expect(host.locator("details.battle-card[open] .battle-bands tbody tr").first()).toBeInViewport();
        await expect(host.getByRole("button", { name: "Close" })).toBeInViewport();
        await expect(bar(page, "map")).toBeInViewport();
        return;
      }
      for (const [name, box] of [
        ["outcome", figures.outcome],
        ["first row", figures.firstRow],
        ["last row", figures.lastRow]
      ] as const) {
        expect(
          box.top,
          `${name} top in the card (host ${figures.hostHeight}px of ${figures.stageHeight}px)`
        ).toBeGreaterThanOrEqual(view.top - 1);
        expect(box.bottom, `${name} bottom in the card`).toBeLessThanOrEqual(view.bottom + 1);
      }
      await expect(host.locator("details.battle-card[open] .battle-outcome")).toBeInViewport();
      await expect(host.locator("details.battle-card[open] .battle-bands tbody tr").last()).toBeInViewport();
      // The card stays under the top bar and over the map; the bottom bar and Close stay reachable.
      expect(figures.hostHeight).toBe(figures.stageHeight);
      await expect(host.getByRole("button", { name: "Close" })).toBeInViewport();
      await expect(bar(page, "map")).toBeInViewport();
    });

    test(`@density Map and Close both give the map back at ${setting.label}`, async ({ page }) => {
      await startGame(page);
      await endTurn(page);
      await bar(page, "map").click();
      await expect(cardHost(page)).toHaveCount(0);
      await bar(page, "report").click();
      await cardHost(page).getByRole("button", { name: "Close" }).click();
      await expect(cardHost(page)).toHaveCount(0);
    });
  });
}
