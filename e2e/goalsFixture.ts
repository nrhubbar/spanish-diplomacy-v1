import { expect, type Page } from "@playwright/test";
import { sendOrders, startButton } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/app";

// The Tiny Front fixture with other end rules, for the results screens that need several winners
// or nobody (e2e/goals.spec.ts and the captures).

/**
 * The fixture's end rules, swapped on its way to the page: the game's own Vite server hands out
 * the scenario as a module, and this rewrites its `victory` block.
 */
async function withVictory(page: Page, victory: string): Promise<void> {
  await page.route(/tiny-front\/scenario\.json/u, async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    const body = text.replace(/export const victory = \{[^;]*\};/u, `export const victory = ${victory};`);
    expect(body).not.toBe(text);
    await route.fulfill({ body, contentType: "text/javascript", response });
  });
}

const count = (n: number) => `{ "@type": "holds-count", "@data": { "count": ${String(n)} } }`;

/** Both sides must hold a territory when the last turn (1) ends: a hold-out goal each, so both win. */
export async function holdOutGoals(page: Page): Promise<void> {
  await withVictory(
    page,
    `{ "territoryShare": 0.6, "cityShare": 1, "tieBreak": ["territories"], "endTurn": 1, "goals": { "red": { "requires": [${count(1)}], "ends": false }, "blue": { "requires": [${count(1)}], "ends": false } } }`
  );
}

/** The last turn is 1 and each goal asks for 99 territories: nobody wins. */
export async function noGoalsHold(page: Page): Promise<void> {
  await withVictory(
    page,
    `{ "territoryShare": 0.6, "cityShare": 1, "tieBreak": ["territories"], "endTurn": 1, "goals": { "red": { "requires": [${count(99)}], "ends": true }, "blue": { "requires": [${count(99)}], "ends": true } } }`
  );
}

/** Two local players (Red League and Blue Union) each send no orders; the results screen follows. */
export async function playOneTurnAsTwo(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  await page.getByLabel("Scenario").selectOption("tiny-front");
  await page.locator("#actor-blue").selectOption("local-human");
  await startButton(page).click();
  await page.getByRole("button", { name: t("app.handoff.continue", { side: "Red League" }) }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await sendOrders(page);
  await page.getByRole("button", { name: t("app.handoff.continue", { side: "Blue Union" }) }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await sendOrders(page);
}
