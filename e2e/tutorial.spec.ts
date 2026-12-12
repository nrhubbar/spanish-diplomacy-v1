import { expect, type Page, test } from "@playwright/test";
import { cardHost, openFold, unitsSection } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/tutorial";
import "../src/main/i18n/en/card";

// The guide on the tutorial game, from the menu's Tutorial button, on a phone: the first turn's six
// pointed steps, one line each, then the next turn's first lesson. Every step is advanced by the
// player's own action. The dice are fixed by a seed per test, so each test plays one known game.

test.use({ viewport: { height: 844, width: 390 } });

/** The one line on screen, from the map's ring or from a ring round a control. */
const line = (page: Page) => page.locator(".guide-line .guide-title");

async function startTutorial(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Tutorial" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
}

/**
 * The browser's dice for this page, fixed (`window.__e2eSeed`, read by the local host in the e2e build): the same
 * seed rolls the same battles every run. A fresh seed per test, so the tests do not depend on each other.
 */
async function withSeed(page: Page, seed: string): Promise<void> {
  await page.addInitScript((value) => {
    (window as unknown as { __e2eSeed?: string }).__e2eSeed = value;
  }, seed);
}

/** Steps 1 to 5 of the guide: open Madrid, tick its units, attack Andalucía, recruit, end the turn; stops at the report's first line. */
async function playFirstTurn(page: Page): Promise<void> {
  // 1: open a place. The first prompt stands down for the guide: one line, not two.
  await expect(line(page)).toHaveText("Tap Madrid.");
  await expect(page.locator(".guide-line")).toHaveCount(1);
  await page.locator('.map-marker[data-territory-id="madrid"]').click();
  // 2: tick units.
  await expect(line(page)).toHaveText(t("tutorial.tick"));
  await expect(page.locator(".tutorial-ring")).toBeVisible();
  await unitsSection(cardHost(page)).locator("> summary").click();
  await cardHost(page).locator(".tick-all").click();
  // 3: attack the ground the goal needs: Andalucía, where the Republic already has a regiment.
  await expect(line(page)).toHaveText("Attack Andalucía.");
  await cardHost(page)
    .getByRole("button", { exact: true, name: t("card.rowMove") })
    .click();
  await expect(line(page)).toHaveText("Attack Andalucía.");
  await cardHost(page)
    .locator(".pick-list")
    .getByRole("button", { name: /^Andalucía\b/ })
    .first()
    .click();
  // 4: recruit.
  await expect(line(page)).toHaveText(t("tutorial.recruit", { place: "Madrid" }));
  await openFold(page, "recruit");
  await cardHost(page)
    .locator('details[data-section="recruit"] .buy-type:not([data-greyed="true"]) .step-button:last-child')
    .first()
    .click();
  // 5: end the turn.
  await expect(line(page)).toHaveText(t("tutorial.end"));
  await endAndSend(page, true);
}

async function endAndSend(page: Page, guided = false): Promise<void> {
  await page.getByRole("button", { exact: true, name: "End" }).click();
  // On turn 1 the guide's next line points at Send.
  if (guided) await expect(line(page)).toHaveText(t("tutorial.send"));
  await page
    .getByRole("complementary", { exact: true, name: "Orders" })
    .getByRole("button", { exact: true, name: "Send" })
    .click();
}

/** A seed whose turn-1 attack on Andalucía takes Sevilla and Córdoba and holds them: the game ends at turn 3's resolution. */
const winningSeed = "s7";

/** A seed whose turn-1 attack fails to take the cities, so the board still has a goal to fight for and turn 2 offers a lesson. */
const missSeed = "s12";

const resolution = (page: Page) => page.getByRole("heading", { level: 1, name: /^(Turn resolution|.+ wins)$/ });

test("plays the first turn on a phone, then meets the next turn's first lesson", async ({ page }) => {
  await withSeed(page, missSeed);
  await startTutorial(page);
  await playFirstTurn(page);
  // 6: read a battle. No game ends before turn 3, so turn 1 is always followed by a turn 2.
  const heading = resolution(page);
  await expect(heading).toBeAttached();
  await expect(heading).toHaveText("Turn resolution");
  await expect(line(page)).toHaveText(t("tutorial.report"));
  await page.locator(".report-battle-list summary").first().click();
  await expect(page.locator(".guide-line")).toHaveCount(0);
  // Then the next turn: the guide stays open and offers the lesson that fits the board, one line.
  await page.getByRole("button", { exact: true, name: "Plan" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await expect(page.locator(".guide-line")).toHaveCount(1);
});

test("holds Sevilla and Córdoba to the end of turn 3 and wins", async ({ page }) => {
  await withSeed(page, winningSeed);
  await startTutorial(page);
  await playFirstTurn(page);
  // The attack took both cities (this seed's dice), but the goal holds only from the end of turn 3.
  for (let turn = 1; turn <= 2; turn += 1) {
    await expect(resolution(page), `turn ${String(turn)} does not end the game`).toHaveText("Turn resolution");
    await page.getByRole("button", { exact: true, name: "Plan" }).click();
    await expect(page.locator(".map-vector")).toBeVisible();
    await endAndSend(page);
  }
  await expect(resolution(page)).toHaveText(/ wins$/);
  await expect(line(page)).toHaveText(t("tutorial.won"));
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
