import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { cardHost, sendOrders, startButton, startGame } from "./turn";

// Per-faction goals (decision 31): the goal panel behind the turn chip, each side's goal in Sides
// (World's Standing tab), and the results screen with several winners or nobody. Captures go to
// build/shots/goals/ (not committed).

const out = "build/shots/goals";

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(out, { recursive: true });
  await page.screenshot({ path: `${out}/${page.context().browser()?.browserType().name() ?? "x"}-${name}.png` });
}

test("the turn chip's goal panel lists the goal's conditions, each with its tick", async ({ page }) => {
  await startGame(page);
  await page.locator(".top-bar .top-turn").click();
  const panel = cardHost(page).getByRole("region", { name: "Your goal" });
  await expect(panel).toBeVisible();
  const lines = panel.locator(".goal-list li");
  await expect(lines).toHaveCount(2);
  // Spain's goal: ten territories and Madrid. The Republic holds Madrid on turn 1 and is short of ten.
  await expect(lines.nth(0)).toContainText("hold 10 territories");
  await expect(lines.nth(0)).toHaveAttribute("data-held", "false");
  await expect(lines.nth(1)).toContainText("Madrid");
  await expect(lines.nth(1)).toHaveAttribute("data-held", "true");
  await expect(panel).toContainText("Every side whose goal holds then wins");
  await shot(page, "goal-panel");
});

test("Sides gives each side's goal in one line", async ({ page }) => {
  await startGame(page);
  await page.locator(".top-bar").getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: "Standing" }).click();
  const goals = host.locator(".score-list .score-goal");
  await expect(goals).toHaveCount(3);
  for (const line of await goals.allTextContents()) expect(line).toMatch(/^Hold 10 territories and hold Madrid\.$/);
  await shot(page, "sides-goals");
});

test("Europe's Sides list gives different goals to different sides", async ({ page }) => {
  await startGame(page, "Europe, September 1805");
  await page.locator(".top-bar").getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: "Standing" }).click();
  const goals = host.locator(".score-list .score-goal");
  expect(await goals.count()).toBeGreaterThan(10);
  const distinct = new Set((await goals.allTextContents()).map((line) => line.trim()));
  expect(distinct.size).toBeGreaterThan(5);
  await shot(page, "sides-goals-europe");
});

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

async function playOneTurnAsTwo(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Create game" }).click();
  await page.getByLabel("Scenario").selectOption("tiny-front");
  await page.locator("#actor-blue").selectOption("local-human");
  await startButton(page).click();
  await page.getByRole("button", { name: "Continue to Red League" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await sendOrders(page);
  await page.getByRole("button", { name: "Continue to Blue Union" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await sendOrders(page);
}

test("two sides whose hold-out goals hold on the last turn share the victory", async ({ page }) => {
  await withVictory(page, `{ "territoryShare": 0.6, "cityShare": 1, "tieBreak": ["territories"], "endTurn": 1, "goals": { "red": { "requires": [${count(1)}], "ends": false }, "blue": { "requires": [${count(1)}], "ends": false } } }`);
  await playOneTurnAsTwo(page);
  await expect(page.getByRole("heading", { level: 1, name: /^(Red League and Blue Union|Blue Union and Red League) share victory$/ })).toBeAttached();
  await expect(page.getByText(/^The game reached its last turn\. .+ held their goals\.$/)).toBeAttached();
  await expect(page.getByRole("button", { name: /^Plan turn/ })).toHaveCount(0);
  await shot(page, "results-shared");
});

test("a last turn that no goal holds on ends with nobody the winner", async ({ page }) => {
  await withVictory(page, `{ "territoryShare": 0.6, "cityShare": 1, "tieBreak": ["territories"], "endTurn": 1, "goals": { "red": { "requires": [${count(99)}], "ends": true }, "blue": { "requires": [${count(99)}], "ends": true } } }`);
  await playOneTurnAsTwo(page);
  await expect(page.getByRole("heading", { level: 1, name: "Nobody wins" })).toBeAttached();
  await expect(page.getByText("so nobody won")).toBeAttached();
  await shot(page, "results-nobody");
});
