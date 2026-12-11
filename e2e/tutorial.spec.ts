import { expect, type Page, test } from "@playwright/test";
import { cardHost, openFold, unitsSection } from "./turn";

// The guide on the tutorial game, from the menu's Tutorial button, on a phone: the first turn's six
// pointed steps, one line each, then the next turn's first lesson. Every step is advanced by the
// player's own action.

test.use({ viewport: { height: 844, width: 390 } });

/** The one line on screen, from the map's ring or from a ring round a control. */
const line = (page: Page) => page.locator(".guide-line .guide-title");

async function startTutorial(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Tutorial" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
}

test("plays the first turn on a phone, then meets the next turn's first lesson", async ({ page }) => {
  await startTutorial(page);
  // 1: open a place. The first prompt stands down for the guide: one line, not two.
  await expect(line(page)).toHaveText("Tap Madrid.");
  await expect(page.locator(".guide-line")).toHaveCount(1);
  await page.locator('.map-marker[data-territory-id="madrid"]').click();
  // 2: tick units.
  await expect(line(page)).toHaveText("Tick your units.");
  await expect(page.locator(".tutorial-ring")).toBeVisible();
  await unitsSection(cardHost(page)).locator("> summary").click();
  await cardHost(page).locator(".tick-all").click();
  // 3: attack the ground the goal needs: Andalucía, where the Republic already has a regiment.
  await expect(line(page)).toHaveText("Attack Andalucía.");
  await cardHost(page).getByRole("button", { exact: true, name: "Move or attack" }).click();
  await expect(line(page)).toHaveText("Attack Andalucía.");
  await cardHost(page)
    .locator(".pick-list")
    .getByRole("button", { name: /^Andalucía\b/ })
    .first()
    .click();
  // 4: recruit.
  await expect(line(page)).toHaveText("Recruit at Madrid.");
  await openFold(page, "recruit");
  await cardHost(page)
    .locator('details[data-section="recruit"] .buy-type:not([data-greyed="true"]) .step-button:last-child')
    .first()
    .click();
  // 5: end the turn.
  await expect(line(page)).toHaveText("End your turn.");
  await page.getByRole("button", { exact: true, name: "End turn" }).click();
  await expect(line(page)).toHaveText("Send your orders.");
  await page
    .getByRole("complementary", { exact: true, name: "Orders" })
    .getByRole("button", { exact: true, name: "Send orders" })
    .click();
  // 6: read a battle. The dice are real: a lucky attack takes Sevilla and Córdoba, the tutorial's
  // goal, and the game is won on its first turn; the battle lesson is the same either way.
  const heading = page.getByRole("heading", { level: 1, name: /^(Turn resolution|.+ wins)$/ });
  await expect(heading).toBeAttached();
  await expect(line(page)).toHaveText("Open a battle.");
  await page.locator(".report-battle-list summary").first().click();
  if ((await heading.textContent()) !== "Turn resolution") {
    await expect(line(page)).toHaveText("You won the tutorial.");
    return;
  }
  await expect(page.locator(".guide-line")).toHaveCount(0);
  // Then the next turn: the guide stays open and offers the lesson that fits the board, one line.
  await page.getByRole("button", { exact: true, name: "Start planning" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await expect(page.locator(".guide-line")).toHaveCount(1);
});

test("tapping the enemy place itself: the guide points inside its Invade card", async ({ page }) => {
  await startTutorial(page);
  await expect(line(page)).toHaveText("Tap Madrid.");
  await page.locator('.map-marker[data-territory-id="andalucia"]').click();
  await expect(line(page)).toHaveText("Attack Andalucía.");
  await expect(page.locator(".tutorial-layer")).toHaveAttribute("data-element", "invade");
  await expect(page.locator(".tutorial-ring")).toBeVisible();
  await page.screenshot({ path: "build/shots/tutorial/390-standard-07-invade-pointer.png" });
});
