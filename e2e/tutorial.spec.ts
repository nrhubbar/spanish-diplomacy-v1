import { expect, type Page, test } from "@playwright/test";
import { cardHost, endTurn, openFold, unitsSection } from "./turn";

// The guided first turn: six pointed steps of the real Spain game on a phone, one line each, then
// one more turn with no guidance. Every step is advanced by the player's own action.

test.use({ viewport: { height: 844, width: 390 } });

/** The one line on screen, from the map's ring or from a ring round a control. */
const line = (page: Page) => page.locator(".guide-line .guide-title");

async function showMeHow(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Show me how" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
}

test("plays the six steps on a phone, then a further turn without guidance", async ({ page }) => {
  await showMeHow(page);
  // 1: open a place. The first prompt stands down for the guide: one line, not two.
  await expect(line(page)).toHaveText("Tap Madrid.");
  await expect(page.locator(".guide-line")).toHaveCount(1);
  await page.locator('.map-marker[data-territory-id="madrid"]').click();
  // 2: tick units.
  await expect(line(page)).toHaveText("Tick your units.");
  await expect(page.locator(".tutorial-ring")).toBeVisible();
  await unitsSection(cardHost(page)).locator("> summary").click();
  await cardHost(page).locator(".tick-all").click();
  // 3: attack.
  await expect(line(page)).toHaveText("Attack Castilla y León.");
  await cardHost(page).getByRole("button", { exact: true, name: "Move or attack" }).click();
  await expect(line(page)).toHaveText("Attack Castilla y León.");
  await cardHost(page).locator(".pick-list").getByRole("button", { name: /^Castilla y León\b/ }).first().click();
  // 4: recruit.
  await expect(line(page)).toHaveText("Recruit at Madrid.");
  await openFold(page, "recruit");
  await cardHost(page).locator('details[data-section="recruit"] .buy-type:not([data-greyed="true"]) .step-button:last-child').first().click();
  // 5: end the turn.
  await expect(line(page)).toHaveText("End your turn.");
  await page.getByRole("button", { exact: true, name: "End turn" }).click();
  await expect(line(page)).toHaveText("Send your orders.");
  await page.getByRole("complementary", { exact: true, name: "Orders" }).getByRole("button", { exact: true, name: "Send orders" }).click();
  // 6: read a battle.
  await expect(page.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeAttached();
  await expect(line(page)).toHaveText("Open a battle.");
  await page.locator(".report-battle-list summary").first().click();
  await expect(page.locator(".guide-line")).toHaveCount(0);
  // Then the game goes on: one more turn, with no guidance.
  await page.getByRole("button", { exact: true, name: "Start planning" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await expect(page.locator(".guide-line")).toHaveCount(0);
  await expect(page.locator(".tutorial-layer")).toHaveCount(0);
  await endTurn(page);
  await expect(page.locator(".guide-line")).toHaveCount(0);
  // Finished once: the device remembers, and Start no longer offers it.
  page.on("dialog", (dialog) => { void dialog.accept(); });
  await page.goto("./");
  await expect(page.getByRole("button", { exact: true, name: "Create game" })).toBeVisible();
  await expect(page.getByRole("button", { exact: true, name: "Show me how" })).toHaveCount(0);
});

test("tapping the enemy place itself: the guide points inside its Invade card", async ({ page }) => {
  await showMeHow(page);
  await expect(line(page)).toHaveText("Tap Madrid.");
  await page.locator('.map-marker[data-territory-id="castilla-y-leon"]').click();
  await expect(line(page)).toHaveText("Attack Castilla y León.");
  await expect(page.locator(".tutorial-layer")).toHaveAttribute("data-element", "invade");
  await expect(page.locator(".tutorial-ring")).toBeVisible();
  await page.screenshot({ path: "build/shots/tutorial/390-standard-07-invade-pointer.png" });
});
