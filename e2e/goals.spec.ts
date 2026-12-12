import { expect, test } from "@playwright/test";
import { holdOutGoals, noGoalsHold, playOneTurnAsTwo } from "./goalsFixture";
import { cardHost, startGame, topBar } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/goals";
import "../src/main/i18n/en/summary";

// Per-faction goals: the goal panel behind the turn chip, each side's goal in Sides
// (World's Standing tab), and the results screen with several winners or nobody.  Their captures are in capture.spec.ts.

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
  await expect(panel).toContainText(t("goals.endsWhenHeld"));
});

test("Sides gives each side's goal in one line", async ({ page }) => {
  await startGame(page);
  await topBar(page).getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: "Standing" }).click();
  const goals = host.locator(".score-list .score-goal");
  await expect(goals).toHaveCount(3);
  for (const line of await goals.allTextContents()) expect(line).toMatch(/^Hold 10 territories and hold Madrid\.$/);
});

test("Europe's Sides list gives different goals to different sides", async ({ page }) => {
  await startGame(page, "Europe, September 1805");
  await topBar(page).getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: "Standing" }).click();
  const goals = host.locator(".score-list .score-goal");
  expect(await goals.count()).toBeGreaterThan(10);
  const distinct = new Set((await goals.allTextContents()).map((line) => line.trim()));
  expect(distinct.size).toBeGreaterThan(5);
});

test("two sides whose hold-out goals hold on the last turn share the victory", async ({ page }) => {
  await holdOutGoals(page);
  await playOneTurnAsTwo(page);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /^(Red League and Blue Union|Blue Union and Red League) share victory$/
    })
  ).toBeAttached();
  await expect(page.getByText(/^The game reached its last turn\. .+ held their goals\.$/)).toBeAttached();
  await expect(page.getByRole("button", { name: /^Plan turn/ })).toHaveCount(0);
});

test("a last turn that no goal holds on ends with nobody the winner", async ({ page }) => {
  await noGoalsHold(page);
  await playOneTurnAsTwo(page);
  await expect(page.getByRole("heading", { level: 1, name: "Nobody wins" })).toBeAttached();
  await expect(page.getByText(t("summary.lastTurnDraw"))).toBeAttached();
});
