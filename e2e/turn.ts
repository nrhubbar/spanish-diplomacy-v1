import { expect, type Locator, type Page } from "@playwright/test";

// The steps of a turn that several suites share: starting a game, the bottom bar (U-6),
// selecting a place, Move or attack and its forecast, and ending the turn from the Orders list.

/** The buttons of the bottom bar, by their `data-bar`: the screen's main button is not one of them. */
export type BarButton = "map" | "orders" | "report" | "more";

/**
 * A bottom-bar button. Found by its `data-bar`, because its words also begin other buttons'
 * names ("Map layers", "Turn report", the back link "More") and Orders carries a count.
 */
export function bar(page: Page, id: BarButton): Locator {
  return page.locator(`.bottom-bar [data-bar="${id}"]`);
}

/** The card host: the one panel (U-5), empty while nothing is chosen. */
export function cardHost(page: Page): Locator {
  return page.locator(".card-host");
}

/**
 * From the start screen to turn 1's planning screen with the map drawn: Create game, the
 * scenario chosen by its label (Spain by default), Start campaign.
 */
export async function startGame(page: Page, scenario?: string): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Create game" }).click();
  if (scenario !== undefined) await page.getByLabel("Scenario").selectOption({ label: scenario });
  await page.getByRole("button", { exact: true, name: "Start campaign" }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
}

/** Selects a territory, or picks it as the destination while one is being chosen. */
export async function selectTerritory(page: Page, territoryId: string): Promise<void> {
  await page.locator(`.map-region[data-territory-id="${territoryId}"]`).focus();
  await page.keyboard.press("Enter");
}

/** In the open place card, presses Move or attack and waits for its list of targets. */
export async function chooseMove(page: Page): Promise<void> {
  await cardHost(page).getByRole("button", { exact: true, name: "Move or attack" }).click();
  await expect(cardHost(page).getByRole("list", { name: /^Move from / })).toBeVisible();
}

/**
 * From a list of targets, picks the row of this place, then gives the order from its forecast
 * and waits for the place card's word that it was given.
 */
export async function giveOrderTo(page: Page, place: string): Promise<void> {
  const card = cardHost(page);
  await card.locator(".pick-list").getByRole("button", { name: new RegExp(`^${place}\\b`) }).first().click();
  await card.getByRole("button", { exact: true, name: "Give the order" }).click();
  await expect(card.getByRole("status")).toContainText(place);
}

/** End turn opens the Orders list; Send orders, its last button, ends the turn. */
export async function sendOrders(page: Page): Promise<void> {
  await page.getByRole("button", { exact: true, name: "End turn" }).click();
  const orders = page.getByRole("complementary", { exact: true, name: "Orders" });
  await orders.getByRole("button", { exact: true, name: "Send orders" }).click();
  await expect(orders).toHaveCount(0);
}

/** Ends the turn and waits for the results screen, which opens on the Report card. */
export async function endTurn(page: Page): Promise<void> {
  await sendOrders(page);
  await expect(page.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeAttached();
  await expect(cardHost(page)).toBeVisible();
}
