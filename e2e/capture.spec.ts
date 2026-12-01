import { mkdir } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { waitForCameraStill, zoomFullyOn } from "./mapCamera";
import { bar, cardHost, chooseMove, endTurn, selectTerritory, sendOrders, startGame } from "./turn";

// Visual review pass: walks every screen and state and saves full-page captures under
// build/e2e/screenshots. Run with `npm run e2e:capture` while iterating on the UI.

const directory = "build/e2e/screenshots";

async function capture(page: Page, name: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${test.info().project.name}-${name}.png` });
}

async function waitForMap(page: Page): Promise<void> {
  await expect(page.locator(".map-surface .map-vector")).toBeVisible();
  if (await page.locator(".terrain-layer").count() > 0) {
    await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
    await expect(page.locator(".terrain-layer")).toHaveAttribute("data-refined", "true", { timeout: 15000 });
  }
  await waitForCameraStill(page);
}

/** The card host showing the card of this title. */
function card(page: Page, title: string) {
  return page.getByRole("complementary", { exact: true, name: title });
}

test("@capture walks every screen", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "Spanish Diplomacy" })).toBeVisible();
  await capture(page, "01-home");
  await page.getByRole("button", { exact: true, name: "Create game" }).click();
  await expect(page.getByRole("heading", { name: "Choose the players" })).toBeVisible();
  await capture(page, "02-setup");
  await page.getByRole("button", { exact: true, name: "Start campaign" }).click();
  await waitForMap(page);
  await expect(cardHost(page)).toHaveCount(0);
  await capture(page, "03-planning");

  // A place card: one of the player's places, then contested ground with its districts.
  await selectTerritory(page, "madrid");
  await expect(cardHost(page)).toContainText("Madrid");
  await waitForCameraStill(page);
  await capture(page, "04a-place-card");
  await selectTerritory(page, "andalucia");
  await expect(cardHost(page)).toContainText("Andalucía");
  await waitForCameraStill(page);
  await capture(page, "04b-place-card-contested");

  // More and each card it opens; each card's back link returns to the list.
  await bar(page, "more").click();
  const more = card(page, "More");
  await expect(more).toBeVisible();
  await capture(page, "05a-more");
  for (const [row, name] of [["Rules", "05b-rules"], ["Legend", "05c-legend"], ["Map layers", "05d-map-layers"], ["Briefing", "05e-briefing"]] as const) {
    await more.getByRole("button", { exact: true, name: row }).click();
    await expect(card(page, row)).toBeVisible();
    await capture(page, name);
    await card(page, row).getByRole("button", { exact: true, name: "More" }).click();
    await expect(more).toBeVisible();
  }

  // Settings at both sizes (U-4), and the planning screen at Large.
  await more.getByRole("button", { exact: true, name: "Settings" }).click();
  const settings = card(page, "Settings");
  await expect(settings).toBeVisible();
  await capture(page, "06a-settings");
  await settings.getByRole("radio", { name: "Large" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-size", "large");
  await capture(page, "06b-settings-large");
  await bar(page, "map").click();
  await expect(cardHost(page)).toHaveCount(0);
  await waitForCameraStill(page);
  await capture(page, "06c-planning-large");
  await bar(page, "more").click();
  await more.getByRole("button", { exact: true, name: "Settings" }).click();
  await settings.getByRole("radio", { name: "Standard" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-size", "standard");

  // The Report before any turn is over: every side's score.
  await bar(page, "report").click();
  await expect(card(page, "Report")).toBeVisible();
  await capture(page, "07-report-turn-1");

  // The results screen opens on the Report; a battle opens its card.
  await endTurn(page);
  await waitForMap(page);
  // The main button appears under the pointer that ended the turn; keep hover out of the capture.
  await page.mouse.move(0, 0);
  await capture(page, "08a-results");
  await card(page, "Turn report").locator(".report-battle").first().click();
  await expect(cardHost(page).getByText(/^Battle 1 of \d+$/)).toBeVisible();
  await capture(page, "08b-battle-card");
  await bar(page, "orders").click();
  await expect(card(page, "Orders")).toBeVisible();
  await capture(page, "08c-results-orders");
  await bar(page, "map").click();
  await expect(cardHost(page)).toHaveCount(0);
  await capture(page, "08d-results-map");

  // Turn 2: last turn's Report from the bottom bar.
  await page.getByRole("button", { exact: true, name: "Plan turn 2" }).click();
  await waitForMap(page);
  await bar(page, "report").click();
  await expect(card(page, "Report")).toBeVisible();
  await capture(page, "09-report-turn-2");
  await bar(page, "map").click();
  await page.getByRole("button", { name: /^Funds/ }).click();
  await expect(page.getByRole("region", { name: "Funds detail" })).toBeVisible();
  await capture(page, "10-resource-detail");
});

test("@capture handoff", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Create game" }).click();
  await page.getByLabel("Scenario").selectOption("tiny-front");
  await expect(page.getByRole("heading", { name: "Blue Union" })).toBeVisible();
  await page.locator("#actor-blue").selectOption("local-human");
  await page.getByRole("button", { exact: true, name: "Start campaign" }).click();
  await expect(page.getByRole("heading", { name: "Pass to Red League" })).toBeVisible();
  await capture(page, "11-handoff");
  await page.getByRole("button", { name: /Continue to Red League/ }).click();
  await waitForMap(page);
  await capture(page, "12-fixture-planning");
  await selectTerritory(page, "westfold");
  await chooseMove(page);
  await cardHost(page).locator(".pick-list").getByRole("button", { name: /^Lowlands/ }).click();
  await cardHost(page).getByRole("button", { exact: true, name: "Give the order" }).click();
  await sendOrders(page);
  await expect(page.getByRole("heading", { name: "Pass to Blue Union" })).toBeVisible();
  await expect(page.getByText("Red League has submitted its orders")).toBeVisible();
  await capture(page, "13a-handoff-next-player");
  await page.getByRole("button", { name: /Continue to Blue Union/ }).click();
  await waitForMap(page);
  await sendOrders(page);
  await expect(page.getByRole("heading", { level: 1, name: "Red League wins" })).toBeAttached();
  await waitForMap(page);
  await page.mouse.move(0, 0);
  await capture(page, "13b-game-over");
});

test("@capture order flows", async ({ page }) => {
  await startGame(page);
  await waitForMap(page);
  const host = cardHost(page);
  await selectTerritory(page, "madrid");
  await host.getByRole("button", { exact: true, name: "More\u2026" }).click();
  await expect(host.getByRole("button", { exact: true, name: "Fewer" })).toBeVisible();
  await capture(page, "17a-place-card-more");
  await host.getByRole("button", { exact: true, name: "Fewer" }).click();
  // Move or attack: the targets as numbered rows and pins, the forecast, the order given.
  await chooseMove(page);
  await expect(page.locator(".pin-layer .target-pin").first()).toBeVisible();
  await waitForCameraStill(page);
  await capture(page, "17b-move-targets");
  await host.getByRole("list", { name: "Move from Madrid" }).getByRole("button", { name: /^Castilla y Le\u00f3n/ }).click();
  await expect(host.getByRole("button", { exact: true, name: "Give the order" })).toBeVisible();
  await capture(page, "17c-forecast");
  await host.getByRole("button", { exact: true, name: "Give the order" }).click();
  await expect(host.getByRole("status")).toBeVisible();
  await capture(page, "17d-order-given");
  // Invade, target first: the forces that can reach, one added.
  await selectTerritory(page, "aragon");
  await host.getByRole("button", { exact: true, name: "Invade" }).click();
  await host.getByRole("button", { name: /^Add / }).first().click();
  await expect(host.getByRole("button", { exact: true, name: "Give the order" })).toBeEnabled();
  await capture(page, "17e-invade");
  await host.getByRole("button", { exact: true, name: "Close" }).click();
  // The buying lists.
  await selectTerritory(page, "catalunya");
  await host.getByRole("button", { exact: true, name: "Recruit" }).click();
  await host.getByRole("button", { exact: true, name: "One more Infantry regiment" }).click();
  await expect(host.getByRole("status", { name: "1 ordered" })).toBeVisible();
  await capture(page, "17f-recruit");
  await selectTerritory(page, "castilla-la-mancha");
  await host.getByRole("button", { exact: true, name: "Build" }).click();
  await expect(host.getByRole("heading", { name: "Build in Castilla-La Mancha" })).toBeVisible();
  await capture(page, "17g-build");
  // Flying: the missions, then a raid's districts.
  await selectTerritory(page, "madrid");
  await host.getByRole("button", { name: /^Breguet XIX Light Bombers/ }).click();
  await host.getByRole("button", { exact: true, name: "Fly" }).click();
  await expect(host.getByRole("list", { exact: true, name: "Fly" })).toBeVisible();
  await capture(page, "17h-fly");
  await host.getByRole("list", { exact: true, name: "Fly" }).getByRole("button", { name: /^Raid/ }).click();
  await host.getByRole("list", { exact: true, name: "Raid" }).getByRole("button", { name: /^Castilla y Le\u00f3n/ }).click();
  await expect(host.getByRole("heading", { name: "Which district?" })).toBeVisible();
  await capture(page, "17i-raid-district");
  // End turn opens the Orders list.
  await page.getByRole("button", { exact: true, name: "End turn" }).click();
  await expect(page.getByRole("complementary", { exact: true, name: "Orders" })).toBeVisible();
  await capture(page, "17j-orders-list");
});

test("@capture weather and turn timer", async ({ page }) => {
  // The clock is Playwright's, so the countdown is the same on every run.
  await page.clock.install();
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Create game" }).click();
  await page.getByRole("radio", { name: "5 min" }).check();
  await capture(page, "14a-setup-timer");
  await page.getByRole("button", { exact: true, name: "Start campaign" }).click();
  await waitForMap(page);
  await selectTerritory(page, "catalunya");
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(cardHost(page)).toContainText("Cataluña");
  await capture(page, "14b-planning-timer-weather");
  await page.getByRole("button", { name: "Pause the turn timer" }).click();
  await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
  await capture(page, "14c-paused");
  await page.getByRole("button", { name: "Resume" }).click();
  await page.clock.fastForward("09:52");
  await expect(page.getByRole("timer")).toHaveAttribute("aria-label", /0:0\d/);
  await capture(page, "14d-ten-seconds");
  await page.clock.fastForward("00:15");
  await expect(page.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeAttached();
  await waitForMap(page);
  await page.getByRole("heading", { name: "Conditions" }).scrollIntoViewIfNeeded();
  await capture(page, "14e-time-ran-out");
});

test.describe("@capture relief close-ups at device pixel ratio 2", () => {
  test.use({ deviceScaleFactor: 2 });

  test("@capture relief close-ups", async ({ browserName, isMobile, page }) => {
    // The quality bar is the deepest zoom on a 1440 x 800 desktop at device pixel ratio 2. Four
    // full-zoom walks are heavy in software WebGL, so they run once, in desktop Chromium.
    test.skip(browserName !== "chromium" || isMobile, "Captured once, in desktop Chromium.");
    await startGame(page);
    await waitForMap(page);
    // City labels are Spanish (W2); file names stay ASCII.
    for (const [city, slug] of [["Valencia", "valencia"], ["Barcelona", "barcelona"], ["Sevilla", "sevilla"], ["La Coruña", "la-coruna"]] as const) {
      await zoomFullyOn(page, city);
      await expect(page.locator(".terrain-layer")).toHaveAttribute("data-refined", "true", { timeout: 15000 });
      await capture(page, `15-relief-${slug}`);
    }
  });
});

test("@capture markers at the deepest zoom", async ({ page }) => {
  await startGame(page);
  await waitForMap(page);
  await zoomFullyOn(page, "Madrid");
  await capture(page, "16-markers-deepest");
});
