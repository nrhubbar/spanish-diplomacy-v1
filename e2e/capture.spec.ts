import { mkdir } from "node:fs/promises";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { waitForCameraStill, zoomFullyOn } from "./mapCamera";
import { holdOutGoals, noGoalsHold, playOneTurnAsTwo } from "./goalsFixture";
import {
  bar,
  cardHost,
  chooseMove,
  endTurn,
  fold,
  menuDialog,
  noOrderYet,
  openFold,
  openMenu,
  selectTerritory,
  sendOrders,
  startButton,
  startGame,
  tickAll,
  topBar,
  unitGroup,
  unitsSection
} from "./turn";
import { seedTrade } from "./seeds";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/chat";
import "../src/main/i18n/en/chatScreen";
import "../src/main/i18n/en/diplomacyScreen";
import "../src/main/i18n/en/app";
import "../src/main/i18n/en/buy";
import "../src/main/i18n/en/card";
import "../src/main/i18n/en/summary";
import "../src/main/i18n/en/shell";
import "../src/main/i18n/en/orders";

// Visual review pass: walks every screen and state and saves full-page captures under
// build/e2e/screenshots. Run with `npm run e2e:capture` while iterating on the UI.

const directory = "build/e2e/screenshots";

async function capture(page: Page, name: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${test.info().project.name}-${name}.png` });
}

async function waitForMap(page: Page): Promise<void> {
  await expect(page.locator(".map-surface .map-vector")).toBeVisible();
  if ((await page.locator(".terrain-layer").count()) > 0) {
    await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
    await expect(page.locator(".terrain-layer")).toHaveAttribute("data-refined", "true", { timeout: 15000 });
  }
  await waitForCameraStill(page);
}

/**
 * Scrolls the card's own scroll so this element is at its top. (`scrollIntoView` would also
 * scroll the screen's clipped boxes and lift the whole card on a phone.)
 */
async function scrollCardTo(element: Locator): Promise<void> {
  await element.evaluate((target) => {
    const body = target.closest(".card-body");
    if (body !== null) body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top;
  });
}

/** The card host showing the card of this title. */
function card(page: Page, title: string) {
  return page.getByRole("complementary", { exact: true, name: title });
}

test("@capture walks every screen", async ({ page }) => {
  await page.goto("./");
  await expect(
    page.getByRole("heading", { level: 1, name: "Spirit of Hegemony" }) // wording-ok: name from the scenario or the app, not catalog wording
  ).toBeVisible();
  await capture(page, "01-home");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  await expect(page.getByRole("heading", { name: t("app.setup.title") })).toBeVisible();
  await capture(page, "02-setup");
  // With the 1805 scenario's many sides the cards scroll under a bar that
  // keeps Back and the start button in sight.
  await page.getByLabel("Scenario").selectOption({ label: "Europe, September 1805" });
  await expect(page.locator(".setup-bar")).toBeInViewport({ ratio: 1 });
  await expect(startButton(page)).toBeInViewport({ ratio: 1 });
  await capture(page, "02b-setup-sticky-bar");
  await page.getByLabel("Scenario").selectOption({ label: "Spain, July 1936" });
  await startButton(page).click();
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
  // Contested ground's banner says who attacks and who defends.
  await expect(cardHost(page).locator(".standing-banner")).toBeVisible();
  await waitForCameraStill(page);
  await capture(page, "04b-place-card-contested");

  // Menu, its own dialog over the screen, and each page it opens; each page's back
  // link returns to the list.
  const menu = await openMenu(page);
  await capture(page, "05a-menu");
  // Settings at both sizes, and the planning screen at Large.
  await menu.getByRole("button", { exact: true, name: "Settings" }).click();
  await expect(menu.getByRole("heading", { exact: true, name: "Settings" })).toBeVisible();
  await capture(page, "06a-settings");
  await menu.getByRole("radio", { name: "Large" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-size", "large");
  await capture(page, "06b-settings-large");
  await menu.getByRole("button", { exact: true, name: "Close" }).click();
  await expect(menuDialog(page)).toBeHidden();
  await bar(page, "map").click();
  await expect(cardHost(page)).toHaveCount(0);
  await waitForCameraStill(page);
  await capture(page, "06c-planning-large");
  await openMenu(page);
  await menu.getByRole("button", { exact: true, name: "Settings" }).click();
  await menu.getByRole("radio", { name: "Standard" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-size", "standard");
  await menu.getByRole("button", { exact: true, name: "Close" }).click();

  // The Report before any turn is over: every side's score.
  await bar(page, "report").click();
  await expect(card(page, "Report")).toBeVisible();
  await capture(page, "07-report-turn-1");

  // The results screen opens on the Report; a battle's row folds open onto its card.
  await endTurn(page);
  await waitForMap(page);
  // The main button appears under the pointer that ended the turn; keep hover out of the capture.
  await page.mouse.move(0, 0);
  await capture(page, "08a-results");
  const battle = card(page, "Turn report").locator("details.battle-card").first();
  await battle.locator("> summary").click();
  await expect(battle.locator(".battle-card-body")).toBeVisible();
  await capture(page, "08b-battle-card");
  await bar(page, "orders").click();
  await expect(card(page, "Orders")).toBeVisible();
  await capture(page, "08c-results-orders");
  await bar(page, "map").click();
  await expect(cardHost(page)).toHaveCount(0);
  await capture(page, "08d-results-map");

  // Turn 2: last turn's Report from the bottom bar.
  await page.getByRole("button", { exact: true, name: "Plan" }).click();
  await waitForMap(page);
  await bar(page, "report").click();
  await expect(card(page, "Report")).toBeVisible();
  await capture(page, "09-report-turn-2");
  await bar(page, "map").click();
  await topBar(page)
    .getByRole("button", { name: /^Funds/ })
    .click();
  await expect(page.getByRole("region", { name: "Funds detail" })).toBeVisible();
  await capture(page, "10-resource-detail");
});

test("@capture handoff", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  await page.getByLabel("Scenario").selectOption("tiny-front");
  await expect(page.getByRole("heading", { name: "Blue Union" })).toBeVisible();
  await page.locator("#actor-blue").selectOption("local-human");
  await startButton(page).click();
  await expect(page.getByRole("heading", { name: t("app.handoff.title", { side: "Red League" }) })).toBeVisible();
  await capture(page, "11-handoff");
  await page.getByRole("button", { name: /Continue/ }).click();
  await waitForMap(page);
  await capture(page, "12-fixture-planning");
  await selectTerritory(page, "westfold");
  await chooseMove(page);
  await cardHost(page)
    .locator(".pick-list")
    .getByRole("button", { name: /^Lowlands/ })
    .click();
  await expect(cardHost(page).getByRole("status")).toContainText("Lowlands");
  await sendOrders(page);
  await expect(page.getByRole("heading", { name: t("app.handoff.title", { side: "Blue Union" }) })).toBeVisible();
  await expect(page.getByText("Red League has submitted its orders")).toBeVisible(); // wording-ok: fragment or sentence assembled from catalog lines and scenario names
  await capture(page, "13a-handoff-next-player");
  await page.getByRole("button", { name: /Continue/ }).click();
  await waitForMap(page);
  await sendOrders(page);
  await expect(
    page.getByRole("heading", { level: 1, name: t("summary.wins", { winners: "Red League" }) })
  ).toBeAttached();
  await waitForMap(page);
  await page.mouse.move(0, 0);
  await capture(page, "13b-game-over");
});

test("@capture order flows", async ({ page }) => {
  await startGame(page);
  await waitForMap(page);
  const host = cardHost(page);
  // The place card's Units: No order yet's units ticked, the order rows under them.
  await selectTerritory(page, "madrid");
  await tickAll(page);
  await waitForCameraStill(page);
  await capture(page, "17a-place-card-orders");
  // Move or attack: the targets as numbered rows with their odds, and pins; a tap gives the order.
  await chooseMove(page);
  await expect(page.locator(".pin-layer .target-pin").first()).toBeVisible();
  await waitForCameraStill(page);
  await capture(page, "17b-move-targets");
  await host
    .getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })
    .getByRole("button", { name: /^Castilla y Le\u00f3n/ })
    .click();
  await expect(host.getByRole("button", { exact: true, name: "Undo" })).toBeVisible();
  await capture(page, "17c-order-given");
  // A unit's details: one table of its figures, then what it does to the die.
  const units = unitsSection(host);
  await units
    .getByRole("button", { name: /^Details of / })
    .first()
    .click();
  await expect(units.locator(".unit-table").first()).toBeVisible();
  await capture(page, "17d-unit-details");
  await units
    .getByRole("button", { name: /^Details of / })
    .first()
    .click();
  // Change order: the Madrid guards leave the attack for No order yet, ticked for another order.
  await unitGroup(host, "Attack Castilla y Le\u00f3n")
    .getByRole("button", { name: /^Change the order of Madrid Assault/ })
    .click();
  await expect(host.getByRole("status")).toContainText("ready for another"); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
  await expect(noOrderYet(host).getByRole("checkbox", { name: /^Madrid Assault/ })).toBeChecked();
  await capture(page, "17n-change-order");
  // Units grouped by order: the guards' new order, to Castilla-La Mancha, makes a second group.
  await chooseMove(page, { tick: false });
  await host
    .getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })
    .getByRole("button", { name: /^Castilla-La Mancha/ })
    .click();
  await expect(unitGroup(host, "Move to Castilla-La Mancha")).toBeVisible();
  await scrollCardTo(unitGroup(host, "Attack Castilla y Le\u00f3n"));
  await capture(page, "17m-units-groups");
  // Invade, at the end of an enemy place's card: the forces that can reach, one added.
  await selectTerritory(page, "aragon");
  const force = fold(host, "force");
  await force.locator("> summary").click();
  await force.getByRole("button", { name: /^Add / }).click();
  await expect(host.getByRole("button", { exact: true, name: t("card.giveOrder") })).toBeEnabled();
  await host.getByRole("button", { exact: true, name: t("card.giveOrder") }).scrollIntoViewIfNeeded();
  await capture(page, "17e-invade");
  // Invade's fold: the odds, a closed and indented section per sending place, On the die closed.
  await force.locator("> summary").click();
  await expect(fold(host, "die")).not.toHaveAttribute("open");
  await scrollCardTo(fold(host, "invade"));
  await capture(page, "17o-invade-folds");
  await host.getByRole("button", { exact: true, name: "Close" }).click();
  // An enemy place's forces as tables, the units as small cards; closed at
  // first, its heading with their totals.
  await selectTerritory(page, "castilla-y-leon");
  await expect(fold(host, "enemy")).not.toHaveAttribute("open");
  await openFold(page, "enemy");
  await capture(page, "17l-invade-enemy-forces");
  await host.getByRole("button", { exact: true, name: "Close" }).click();
  // The buying sections, each leading with its queue.
  await selectTerritory(page, "catalunya");
  await openFold(page, "recruit");
  await host.getByRole("button", { exact: true, name: t("buy.moreOf", { name: "Infantry regiment" }) }).click();
  await expect(host.getByRole("status", { name: "1 ordered" })).toBeVisible();
  await capture(page, "17f-recruit");
  await selectTerritory(page, "castilla-la-mancha");
  const build = await openFold(page, "build");
  const district = fold(build, "district");
  await district.locator("> summary").click();
  await district.getByRole("button", { name: /^Add / }).first().click();
  await expect(build.getByRole("list", { exact: true, name: "Being built" })).toBeVisible();
  await capture(page, "17g-build");
  // Aircraft are units: a bomber ticked offers its missions as rows under No order yet; then a raid's districts.
  await selectTerritory(page, "madrid");
  await noOrderYet(host)
    .getByRole("checkbox", { name: /^Breguet XIX Light Bombers/ })
    .check();
  await expect(host.getByRole("button", { name: /^Raid/ })).toBeVisible();
  await capture(page, "17h-missions");
  await host.getByRole("button", { name: /^Raid/ }).click();
  await host
    .getByRole("list", { exact: true, name: "Raid" })
    .getByRole("button", { name: /^Castilla y Le\u00f3n/ })
    .click();
  await expect(host.getByRole("heading", { name: "Which district?" })).toBeVisible();
  await capture(page, "17i-raid-district");
  // End turn opens the Orders list.
  await page.getByRole("button", { exact: true, name: "End" }).click();
  const orders = page.getByRole("complementary", { exact: true, name: "Orders" });
  await expect(orders).toBeVisible();
  await capture(page, "17j-orders-list");
  // The side's Production card, linked from Orders.
  await orders.getByRole("button", { exact: true, name: "Production" }).click();
  await expect(page.getByRole("complementary", { exact: true, name: "Production" })).toBeVisible();
  await capture(page, "17k-production");
});

test("@capture weather and turn timer", async ({ page }) => {
  // The clock is Playwright's, so the countdown is the same on every run.
  await page.clock.install();
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  await page.getByRole("radio", { name: "5 min" }).check();
  await capture(page, "14a-setup-timer");
  await startButton(page).click();
  await waitForMap(page);
  await selectTerritory(page, "catalunya");
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(cardHost(page)).toContainText("Cataluña");
  await capture(page, "14b-planning-timer-weather");
  await page.getByRole("button", { name: t("app.timer.pause") }).click();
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
    // City labels are Spanish; file names stay ASCII.
    for (const [city, slug] of [
      ["Valencia", "valencia"],
      ["Barcelona", "barcelona"],
      ["Sevilla", "sevilla"],
      ["La Coruña", "la-coruna"]
    ] as const) {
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

// Goals, the Manifest tree, Diplomacy, chat, the results of several winners or none, and the tutorial.

async function openWorldTab(page: Page, tab: string): Promise<Locator> {
  await topBar(page).getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: tab }).click();
  return host;
}

test("@capture goals: the turn chip's panel and Sides", async ({ page }) => {
  await startGame(page);
  await waitForMap(page);
  await page.locator(".top-bar .top-turn").click();
  await expect(cardHost(page).getByRole("region", { name: "Your goal" })).toBeVisible();
  await capture(page, "18a-goal-panel");
  await page.getByRole("button", { exact: true, name: "Close" }).click();
  const host = await openWorldTab(page, "Standing");
  await expect(host.locator(".score-goal").first()).toBeVisible();
  await capture(page, "18b-sides-goals");
});

test("@capture the Manifest tree, Europe", async ({ page }) => {
  await startGame(page, "Europe, September 1805");
  await waitForMap(page);
  const host = await openWorldTab(page, "Manifest");
  await expect(host.getByRole("group", { name: /^Manifest tree/ })).toBeVisible();
  await capture(page, "19-manifest-tree");
});

test("@capture Europe's sea zones on the map and a zone's card, at 390 wide", async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 });
  await startGame(page, "Europe, September 1805");
  await waitForMap(page);
  await capture(page, "19b-sea-zones-map");
  await selectTerritory(page, "sea-gibraltar", { units: false });
  await expect(cardHost(page).locator(".card-header h2")).toHaveText("Strait of Gibraltar"); // wording-ok: zone name from the scenario
  await openFold(page, "enemy");
  await waitForCameraStill(page);
  await capture(page, "19c-sea-zone-card");
});

test("@capture the Diplomacy tab: the sides, a side, the treaty builder", async ({ page }) => {
  await startGame(page);
  await waitForMap(page);
  const host = await openWorldTab(page, "Diplomacy");
  await expect(host.getByRole("heading", { exact: true, name: t("diplomacyScreen.sidesHeading") })).toBeVisible();
  await capture(page, "20a-diplomacy-sides");
  await host.getByRole("button", { name: /^Northern Insurgent Command\./ }).click();
  await expect(host.getByRole("heading", { name: "Northern Insurgent Command" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
  await capture(page, "20b-diplomacy-side");
  await host.getByRole("button", { name: t("diplomacyScreen.propose") }).click();
  await host.getByRole("button", { exact: true, name: t("diplomacyScreen.addToOffer") }).click();
  await host.getByRole("button", { exact: true, name: t("diplomacyScreen.choice.tradeAgreement") }).click();
  await expect(host.getByRole("heading", { name: t("diplomacyScreen.summaryHeading") })).toBeVisible();
  await capture(page, "20c-treaty-builder");
});

test("@capture Talk: a computer's answer", async ({ page }) => {
  await startGame(page);
  await waitForMap(page);
  const host = await openWorldTab(page, "Diplomacy");
  await expect(host.getByRole("region", { name: "Talk" })).toBeVisible();
  await capture(page, "21a-talk");
  await host.getByRole("button", { name: /^Southern Insurgent Command\./ }).click();
  await host.getByRole("button", { name: t("chatScreen.talkLabel", { name: "Southern Insurgent Command" }) }).click();
  await host.getByRole("button", { exact: true, name: "Ask" }).click();
  await capture(page, "21b-talk-ask");
  await host
    .getByRole("button", {
      name: `${t("chatScreen.askTitle", { name: "Southern Insurgent Command" })}: ${t("chat.ask.pact")}`
    })
    .click();
  await expect(host.locator(`li.chat-msg[data-kind="reply"]`)).toHaveCount(1);
  await capture(page, "21c-talk-answer");
});

test("@capture results: several winners, then nobody", async ({ page }) => {
  await holdOutGoals(page);
  await playOneTurnAsTwo(page);
  await expect(page.getByRole("heading", { level: 1, name: /share victory$/ })).toBeAttached();
  await capture(page, "22a-results-shared");
  await page.unroute(/tiny-front\/scenario\.json/u);
  await noGoalsHold(page);
  await playOneTurnAsTwo(page);
  await expect(page.getByRole("heading", { level: 1, name: "Nobody wins" })).toBeAttached();
  await capture(page, "22b-results-nobody");
});

test("@capture the guided first turn's first step", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Tutorial" }).click();
  await waitForMap(page);
  await expect(page.locator(".guide-line .guide-title")).toHaveText("Tap Madrid.");
  await capture(page, "23-tutorial-step-1");
});

test("@capture the main menu, Settings and Credits", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("button", { exact: true, name: "Local" })).toBeVisible();
  await capture(page, "menu");
  await page.getByRole("button", { exact: true, name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await capture(page, "settings");
  await page.getByRole("button", { exact: true, name: "Back" }).click();
  await page.getByRole("button", { exact: true, name: "Credits" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Credits" })).toBeVisible();
  await capture(page, "credits");
  await page.getByRole("heading", { level: 2, name: "Software" }).click();
  await expect(page.getByText(/^react \d/)).toBeVisible();
  await capture(page, "credits-software");
});

test("@capture Revision 3's screens: Settings' Map, Earnings with Trade, the terms table, Credits open", async ({
  page
}) => {
  await startGame(page);
  await waitForMap(page);
  const menu = await openMenu(page);
  await menu.getByRole("button", { exact: true, name: "Settings" }).click();
  await menu.getByRole("region", { name: t("shell.settings.map") }).scrollIntoViewIfNeeded();
  await capture(page, "24a-settings-map");
  await menu.getByRole("button", { exact: true, name: "Close" }).click();
  await seedTrade(page);
  await topBar(page)
    .getByRole("button", { name: /^Funds/ })
    .click();
  const detail = page.getByRole("region", { name: "Funds detail" });
  await detail.locator('tr[data-section="trade"] button.ledger-fold').click();
  await detail.locator("button.ledger-partner").click();
  await capture(page, "24b-earnings-trade");
  await detail.getByRole("button", { name: "Close" }).click();
  const host = await openWorldTab(page, "Diplomacy");
  await host.getByRole("button", { name: /^Northern Insurgent Command\./ }).click();
  await host.getByRole("button", { name: t("diplomacyScreen.propose") }).click();
  await host.getByRole("button", { exact: true, name: t("diplomacyScreen.addToAsk") }).click();
  await host.getByRole("button", { exact: true, name: t("diplomacyScreen.choice.handGround") }).click();
  await host.getByRole("button", { exact: true, name: t("diplomacyScreen.addToOffer") }).click();
  await host.getByRole("button", { exact: true, name: t("diplomacyScreen.choice.passage") }).click();
  await capture(page, "24c-builder-kinds");
  await host.getByRole("button", { name: t("diplomacyScreen.send") }).click();
  await host.getByRole("button", { name: /^A treaty with Northern Insurgent Command/ }).click();
  await expect(host.locator("table.dip-terms")).toBeVisible();
  await capture(page, "24d-terms-table");
});

test("@capture every credit card, open", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Credits" }).click();
  const sections = page.locator("details.credit-section");
  await expect(sections.first()).toBeVisible();
  for (const section of await sections.all()) await section.locator("> summary").click();
  await expect(page.getByText(/^react \d/)).toBeVisible();
  await capture(page, "credits-open");
});

test("@capture the main menu on a landscape phone", async ({ page }) => {
  await page.setViewportSize({ height: 390, width: 844 });
  await page.goto("./");
  await expect(page.getByRole("button", { exact: true, name: "Local" })).toBeVisible();
  await capture(page, "menu-landscape");
});

test("@capture the tutorial's first turn", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Tutorial" }).click();
  await expect(page.locator(".guide-line .guide-title")).toHaveText("Tap Madrid.");
  await waitForMap(page);
  await capture(page, "tutorial-turn1");
});
