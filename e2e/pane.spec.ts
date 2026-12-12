import { expect, type Page, test } from "@playwright/test";
import {
  bar,
  cardHost,
  chooseMove,
  endTurn,
  giveOrderTo,
  noOrderYet,
  selectTerritory,
  startGame,
  topBar,
  unitsSection
} from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/feedback";
import "../src/main/i18n/en/buy";
import "../src/main/i18n/en/orders";
import "../src/main/i18n/en/card";

// The card host's size, Invade and Reinforce, and the casualties, in a real layout.

const fits = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Opens an enemy place, whose card ends with its Invade section (no Invade button). */
async function invade(page: Page, territoryId: string, name: string): Promise<void> {
  await selectTerritory(page, territoryId);
  await expect(cardHost(page).getByRole("heading", { name: `Invade ${name}` })).toBeVisible();
}

/** Give the order, at the end of a scroll; greyed, its name carries its reason. */
const give = (page: Page) => cardHost(page).getByRole("button", { exact: true, name: "Order" });

test("the card docks right, 400 px wide, under the top bar, beside the dock, and nothing scrolls sideways", async ({
  isMobile,
  page
}) => {
  test.skip(isMobile, "A phone's card sits at the bottom (below).");
  await startGame(page);
  await selectTerritory(page, "madrid");
  const card = cardHost(page);
  for (const width of [1440, 1280, 1024]) {
    await page.setViewportSize({ height: 800, width });
    await expect.poll(async () => Math.round((await card.boundingBox())?.width ?? 0)).toBe(400);
    const [box, top, dock, main] = await Promise.all([
      card.boundingBox(),
      topBar(page).boundingBox(),
      page.locator(".bottom-bar .bar-items").boundingBox(),
      page.locator(".bottom-bar .bar-main").boundingBox()
    ]);
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(width);
    expect(box?.y ?? 0).toBeGreaterThanOrEqual((top?.y ?? 0) + (top?.height ?? 0) - 1);
    // No bottom bar on a wide screen; the card runs to the foot of the
    // window, and the dock and the main button float over the map, left of it.
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(800);
    expect((dock?.x ?? 0) + (dock?.width ?? 0)).toBeLessThanOrEqual((box?.x ?? 0) + 1);
    expect((main?.x ?? 0) + (main?.width ?? 0)).toBeLessThanOrEqual((box?.x ?? 0) + 1);
    expect(main?.x ?? 0).toBeGreaterThan((dock?.x ?? 0) + (dock?.width ?? 0));
    expect(await fits(page)).toBe(true);
  }
  // The grip on its left edge widens it with Left, and Enter puts it back.
  const grip = page.getByRole("separator", { exact: true, name: "Pane width" });
  await grip.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => Math.round((await card.boundingBox())?.width ?? 0)).toBeGreaterThan(400);
  await page.keyboard.press("Enter");
  await expect.poll(async () => Math.round((await card.boundingBox())?.width ?? 0)).toBe(400);
});

test("Invade lists every force that can reach, with the forecast on top and Give the order", async ({ page }) => {
  await startGame(page);
  await invade(page, "castilla-y-leon", "Castilla y León");
  const card = cardHost(page);
  // A section for each place that can send forces, each with Add.
  const forces = card.locator('[data-section="invade"] details.fold[data-section="force"]');
  expect(await forces.count()).toBeGreaterThanOrEqual(3);
  await expect(give(page)).toBeDisabled();
  const cantabria = forces.filter({ has: page.locator("summary", { hasText: "From Cantabria" }) });
  await cantabria.locator("> summary").click();
  await card.getByRole("button", { exact: true, name: "Add Cantabria" }).click();
  await expect(card.getByRole("button", { exact: true, name: "Remove Cantabria" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(card.getByText(t("card.counted", { count: 1, place: "Cantabria" }))).toBeVisible();
  await expect(card.getByText(/^≈ \d+:\d+ · \d+%$/)).toBeVisible();
  await expect(give(page)).toBeEnabled();
  // A tap on a force's place on the map adds it too.
  await selectTerritory(page, "madrid");
  await expect(card.locator(".forecast-lines")).toContainText(/\d+ units? from Madrid/);
  await forces
    .filter({ has: page.locator("summary", { hasText: "From Madrid" }) })
    .locator("> summary")
    .click();
  await expect(card.getByRole("button", { exact: true, name: "Remove Madrid" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  expect(await card.locator(".card-body").evaluate((body) => body.scrollWidth <= body.clientWidth)).toBe(true);
  await give(page).click();
  await expect(card.getByRole("status")).toContainText("Castilla y León"); // wording-ok: name from the scenario or the app, not catalog wording
  await bar(page, "orders").click();
  await expect(card.getByRole("list", { exact: true, name: "Moves" })).toContainText(
    t("orders.route", { from: "Cantabria", to: "Castilla y León" })
  );
});

test("taking back an attack takes its Air Support off the map too", async ({ isMobile, page }) => {
  test.skip(isMobile, "The same orders, given on a wide screen.");
  await startGame(page);
  await selectTerritory(page, "madrid");
  await chooseMove(page);
  await giveOrderTo(page, "Castilla y León");
  const card = cardHost(page);
  // The bomber is a unit of Madrid's, still in No order yet; its missions are rows under it, given on a tap.
  await noOrderYet(card)
    .getByRole("checkbox", { name: /^Breguet XIX Light Bombers/ })
    .check();
  await card.getByRole("button", { name: /^Support/ }).click();
  await card
    .getByRole("list", { name: "Air Support" })
    .getByRole("button", { name: /^Castilla y León/ })
    .click();
  await expect(card.getByRole("status")).toContainText("Castilla y León"); // wording-ok: name from the scenario or the app, not catalog wording
  await expect(page.locator(".map-routes .map-route")).toHaveCount(1);
  await expect(page.locator(".air-mission-line")).toHaveCount(1);
  await bar(page, "orders").click();
  await card
    .getByRole("button", { exact: true, name: t("buy.removeNamed", { name: "Madrid to Castilla y León" }) })
    .click();
  await expect(page.locator(".map-routes .map-route")).toHaveCount(0);
  await expect(page.locator(".air-mission-line")).toHaveCount(0);
  await expect(card).toContainText(t("feedback.supportCancelled", { places: "Castilla y León" }));
});

test("on a phone the card takes the bottom half, and up to 85% for Units or Invade", async ({ isMobile, page }) => {
  test.skip(!isMobile, "The card sits at the bottom on phones.");
  await startGame(page);
  const screen = page.viewportSize()?.height ?? 0;
  const card = cardHost(page);
  // One of the side's places with none of its units: the bottom half.
  await selectTerritory(page, "castilla-la-mancha");
  await expect(card).toHaveAttribute("data-tall", "false");
  expect((await card.boundingBox())?.height ?? screen).toBeLessThanOrEqual(screen / 2 + 1);
  // Compact pass: a place with the side's units is tall, for its Units.
  await selectTerritory(page, "madrid");
  await expect(card).toHaveAttribute("data-tall", "true");
  await invade(page, "castilla-y-leon", "Castilla y León");
  await expect(card).toHaveAttribute("data-tall", "true");
  const box = await card.boundingBox();
  expect(box?.height ?? screen).toBeLessThanOrEqual(screen * 0.85 + 1);
  expect(Math.round(box?.width ?? 0)).toBe(page.viewportSize()?.width ?? 0);
  expect(await fits(page)).toBe(true);
});

test("the Report says the men lost in battle, and stays on the screen", async ({ page }) => {
  await startGame(page);
  await endTurn(page);
  const report = page.getByRole("complementary", { exact: true, name: "Turn report" });
  await expect(report.getByText(/^You lost (no men|[\d,]+ men|1 man) in battle\.$/)).toBeVisible();
  const box = await report.boundingBox();
  expect(box !== null && box.x >= 0 && box.x + box.width <= (page.viewportSize()?.width ?? 0)).toBe(true);
  expect(await fits(page)).toBe(true);
});

test("Reinforce sends a force by the route the trains can take, and the order holds", async ({ page }) => {
  // Madrid opens with four units and six train places, so this game's stations and yards board half as many.
  await page.route(/\/spanish-civil-war-1936\/scenario\.json/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const fewer = body
      .replace('"unitsPerLevel":2', '"unitsPerLevel":1')
      .replace('"rail-capacity","@data":{"units":2}', '"rail-capacity","@data":{"units":1}');
    expect(fewer).not.toBe(body);
    await route.fulfill({ body: fewer, response });
  });
  await startGame(page);
  await selectTerritory(page, "valencia");
  const card = cardHost(page);
  // Reinforce is a row of Orders (no More…), target first; under No order yet.
  await card.getByRole("button", { exact: true, name: "Reinforce" }).click();
  await expect(card.getByRole("heading", { name: "Reinforce Valencia" })).toBeVisible();
  const madrid = card
    .locator('details.fold[data-section="force"]')
    .filter({ has: page.locator("summary", { hasText: "From Madrid" }) });
  await madrid.locator("> summary").click();
  // The section says how they go.
  await expect(madrid.locator(".card-note")).toContainText(/ · by (rail|march)|units? ·/);
  await card.getByRole("button", { exact: true, name: "Add Madrid" }).click();
  await expect(card.getByText(/units? from Madrid$/)).toBeVisible();
  // Pressed again, it takes them out; nothing stays added.
  await card.getByRole("button", { exact: true, name: "Remove Madrid" }).click();
  await expect(give(page)).toBeDisabled();
  await card.getByRole("button", { exact: true, name: "Add Madrid" }).click();
  await give(page).click();
  await expect(card.getByRole("heading", { name: "Valencia" })).toBeVisible();
  await expect(card.locator(".card-feedback")).toHaveAttribute("data-tone", "given");
  // An order that comes from elsewhere is listed after Units' groups.
  await expect(unitsSection(card).getByRole("list", { name: "Orders here" })).toContainText(
    t("orders.route", { from: "Madrid", to: "Valencia" })
  );
});
