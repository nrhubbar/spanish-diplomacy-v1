import { expect, type Page, test } from "@playwright/test";
import { bar, cardHost, chooseMove, endTurn, giveOrderTo, selectTerritory, startGame } from "./turn";

// The card host's size, Invade and Reinforce, and the casualties, in a real layout.

const fits = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Opens Invade on a place from its card. */
async function invade(page: Page, territoryId: string, name: string): Promise<void> {
  await selectTerritory(page, territoryId);
  await cardHost(page).getByRole("button", { exact: true, name: "Invade" }).click();
  await expect(cardHost(page).getByRole("heading", { name: `Invade ${name}` })).toBeVisible();
}

test("the card docks right, 400 px wide, between the bars, and nothing scrolls sideways", async ({ isMobile, page }) => {
  test.skip(isMobile, "A phone's card sits at the bottom (below).");
  await startGame(page);
  await selectTerritory(page, "madrid");
  const card = cardHost(page);
  for (const width of [1440, 1280, 1024]) {
    await page.setViewportSize({ height: 800, width });
    await expect.poll(async () => Math.round((await card.boundingBox())?.width ?? 0)).toBe(400);
    const [box, top, bottom] = await Promise.all([card.boundingBox(), page.locator(".top-bar").boundingBox(), page.locator(".bottom-bar").boundingBox()]);
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(width);
    expect(box?.y ?? 0).toBeGreaterThanOrEqual((top?.y ?? 0) + (top?.height ?? 0) - 1);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((bottom?.y ?? 0) + 1);
    expect(await fits(page)).toBe(true);
  }
});

test("Invade lists every force that can reach, with the forecast on top and Give the order", async ({ page }) => {
  await startGame(page);
  await invade(page, "castilla-y-leon", "Castilla y León");
  const card = cardHost(page);
  const forces = card.getByRole("list", { exact: true, name: "Your forces" });
  await expect(forces.getByRole("button", { name: /^Add / })).not.toHaveCount(0);
  expect(await forces.getByRole("button", { name: /^Add / }).count()).toBeGreaterThanOrEqual(3);
  const give = card.getByRole("button", { exact: true, name: "Give the order" });
  await expect(give).toBeDisabled();
  await card.getByRole("button", { exact: true, name: "Add Cantabria" }).click();
  await expect(card.getByRole("button", { exact: true, name: "Remove Cantabria" })).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByText("1 unit from Cantabria")).toBeVisible();
  await expect(card.getByText(/^≈ \d+:\d+ · \d+%$/)).toBeVisible();
  await expect(give).toBeEnabled();
  // A tap on a force's place on the map adds it too.
  await selectTerritory(page, "madrid");
  await expect(card.getByRole("button", { exact: true, name: "Remove Madrid" })).toHaveAttribute("aria-pressed", "true");
  expect(await card.locator(".card-body").evaluate((body) => body.scrollWidth <= body.clientWidth)).toBe(true);
  await give.click();
  await expect(card.getByRole("list", { name: "Orders here" })).toContainText("Cantabria to Castilla y León");
});

test("taking back an attack takes its Ground Support off the map too", async ({ isMobile, page }) => {
  test.skip(isMobile, "The same orders, given on a wide screen.");
  await startGame(page);
  await selectTerritory(page, "madrid");
  await chooseMove(page);
  await giveOrderTo(page, "Castilla y León");
  const card = cardHost(page);
  await card.getByRole("button", { name: /^Breguet XIX Light Bombers/ }).click();
  await card.getByRole("button", { exact: true, name: "Fly" }).click();
  await card.getByRole("button", { name: /^Ground Support/ }).click();
  await card.getByRole("list", { name: "Ground Support" }).getByRole("button", { name: /^Castilla y León/ }).click();
  await card.getByRole("button", { exact: true, name: "Give the order" }).click();
  await expect(page.locator(".map-routes .map-route")).toHaveCount(1);
  await expect(page.locator(".air-mission-line")).toHaveCount(1);
  await bar(page, "orders").click();
  await card.getByRole("button", { exact: true, name: "Remove Madrid to Castilla y León" }).click();
  await expect(page.locator(".map-routes .map-route")).toHaveCount(0);
  await expect(page.locator(".air-mission-line")).toHaveCount(0);
  await expect(card).toContainText("Ground Support over Castilla y León is cancelled too. None of your units go there now.");
});

test("on a phone the card takes the bottom half, and up to 85% for Invade's list", async ({ isMobile, page }) => {
  test.skip(!isMobile, "The card sits at the bottom on phones.");
  await startGame(page);
  const screen = page.viewportSize()?.height ?? 0;
  const card = cardHost(page);
  await selectTerritory(page, "madrid");
  await expect(card).toHaveAttribute("data-tall", "false");
  expect((await card.boundingBox())?.height ?? screen).toBeLessThanOrEqual(screen / 2 + 1);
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
    const fewer = body.replace('"unitsPerLevel":2', '"unitsPerLevel":1').replace('"rail-capacity","@data":{"units":2}', '"rail-capacity","@data":{"units":1}');
    expect(fewer).not.toBe(body);
    await route.fulfill({ body: fewer, response });
  });
  await startGame(page);
  await selectTerritory(page, "valencia");
  const card = cardHost(page);
  await card.getByRole("button", { exact: true, name: "More…" }).click();
  await card.getByRole("button", { exact: true, name: "Reinforce" }).click();
  await expect(card.getByRole("heading", { name: "Reinforce Valencia" })).toBeVisible();
  const madrid = card.getByRole("list", { name: "From Madrid" });
  // The row says how they go (U-21).
  await expect(madrid).toContainText(/ · by (rail|march)|units ·/);
  await card.getByRole("button", { exact: true, name: "Add Madrid" }).click();
  await expect(card.getByText(/units? from Madrid$/)).toBeVisible();
  // Pressed again, it takes them out; nothing stays added.
  await card.getByRole("button", { exact: true, name: "Remove Madrid" }).click();
  await expect(card.getByRole("button", { exact: true, name: "Give the order" })).toBeDisabled();
  await card.getByRole("button", { exact: true, name: "Add Madrid" }).click();
  await card.getByRole("button", { exact: true, name: "Give the order" }).click();
  await expect(card.getByRole("heading", { name: "Valencia" })).toBeVisible();
  await expect(card.locator(".card-feedback")).toHaveAttribute("data-tone", "given");
  await expect(card.getByRole("list", { name: "Orders here" })).toContainText("Madrid to Valencia");
});
