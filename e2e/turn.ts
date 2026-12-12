import { expect, type Locator, type Page } from "@playwright/test";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/card";

// The steps of a turn that several suites share: starting a game, the bottom bar and the
// top bar's Menu, selecting a place, the card's folds and the Units section's order groups, Move or attack and its targets, and ending
// the turn from the Orders list.

/** The buttons of the bottom bar (the desktop's dock), by their `data-bar`: the screen's main button is not one of them. */
export type BarButton = "map" | "orders" | "report";

/**
 * A bottom-bar button. Found by its `data-bar`, because its words also begin other buttons'
 * names ("Turn report") and Orders carries a count.
 */
export function bar(page: Page, id: BarButton): Locator {
  return page.locator(`.bottom-bar [data-bar="${id}"]`);
}

/**
 * The top bar: the side and turn, the meters, World and Menu. It is a header inside the screen's
 * main landmark, so it has no role of its own to find it by.
 */
export function topBar(page: Page): Locator {
  return page.locator(".top-bar");
}

/** The card host: the one panel, empty while nothing is chosen. */
export function cardHost(page: Page): Locator {
  return page.locator(".card-host");
}

/** Menu's dialog, on its own layer over the screen. */
export function menuDialog(page: Page): Locator {
  return page.locator("dialog.menu-dialog");
}

/** Opens Menu from the top bar and waits for its list. */
export async function openMenu(page: Page): Promise<Locator> {
  await topBar(page).getByRole("button", { exact: true, name: "Menu" }).click();
  const menu = menuDialog(page);
  await expect(menu.getByRole("heading", { exact: true, name: "Menu" })).toBeVisible();
  return menu;
}

/** Opens a page of Menu by its row (Settings). */
export async function openMenuPage(page: Page, row: string): Promise<Locator> {
  const menu = menuDialog(page);
  if (!(await menu.isVisible())) await openMenu(page);
  await menu.getByRole("button", { exact: true, name: row }).click();
  await expect(menu.getByRole("heading", { exact: true, name: row })).toBeVisible();
  return menu;
}

/**
 * Setup's start button, in its bar at the foot: "Start as {side}" for
 * the one player at this device, "Start" for several or none.
 */
export function startButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Start( as .+)?$/ });
}

/**
 * From the start screen to turn 1's planning screen with the map drawn: Local, the
 * scenario chosen by its label (Spain by default), then the start button.
 */
export async function startGame(page: Page, scenario?: string): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  // A scenario by its id or its name in the picker.
  if (scenario !== undefined) await page.getByLabel("Scenario").selectOption(scenario);
  await startButton(page).click();
  await expect(page.locator(".map-vector")).toBeVisible();
}

/**
 * Selects a territory, or picks it as the destination while one is being chosen. A place card
 * with units of the side has its Units section closed (units-fold); the specs work
 * inside it, so by default it is opened here. `units: false` leaves it as the card opens it.
 */
export async function selectTerritory(
  page: Page,
  territoryId: string,
  { units = true }: { readonly units?: boolean } = {}
): Promise<void> {
  const region = page.locator(`.map-region[data-territory-id="${territoryId}"]`);
  const name = await region.getAttribute("aria-label");
  const card = async (): Promise<{ readonly html: string; readonly title: string | undefined }> => ({
    html: await cardHost(page).evaluateAll((hosts) => hosts.map((host) => host.outerHTML).join("")),
    title: (await cardHost(page).locator(".card-header h2").allTextContents())[0]
  });
  const before = await card();
  await region.focus();
  await page.keyboard.press("Enter");
  if (!units) return;
  // The press has landed once the card shows the place's own card (titled with its name) or has
  // changed at all: another card, as when the press picks a destination, or the same card with a
  // force added. No fixed wait: this follows the card on screen.
  await expect
    .poll(async () => {
      const now = await card();
      return now.title === name || now.html !== before.html;
    })
    .toBe(true);
  // The place's own card has Units only when the side has units there (an enemy place has none);
  // the section comes in the same render as the card.
  if ((await cardHost(page).locator(`details.fold[data-section="units"][data-place="${territoryId}"]`).count()) > 0)
    await openUnits(page);
}

/** Opens the place card's Units section, if it is not open (it starts closed). */
export async function openUnits(page: Page): Promise<void> {
  await openFold(page, "units");
}

/** A fold of the card's scroll by its `data-section` (orders, recruit, build, enemy, invade, force...). */
export function fold(scope: Locator, section: string): Locator {
  return scope.locator(`details.fold[data-section="${section}"]`).first();
}

/** Opens a fold of the card (Recruit, Build, Enemy forces and the rest start closed; Invade open), if it is not open. */
export async function openFold(page: Page, section: string, scope: Locator = cardHost(page)): Promise<Locator> {
  const details = fold(scope, section);
  if ((await details.getAttribute("open")) === null) await details.locator("> summary").click();
  await expect(details).toHaveAttribute("open", "");
  return details;
}

/** The place card's Units section: a fold, closed when the card opens, when the place has the side's units. */
export function unitsSection(scope: Locator): Locator {
  return scope.locator('details.fold[data-section="units"]').first();
}

/**
 * An order group of the Units section by its heading: "No order yet" first,
 * then one per order given ("Attack Aragón", "Move to Valencia", "Replenish").
 */
export function unitGroup(scope: Locator, name: string | RegExp): Locator {
  return unitsSection(scope).getByRole("region", { name: typeof name === "string" ? new RegExp(`^${name}`) : name });
}

/** The No order yet group, which holds Tick all and, under its units, the order rows for the ticked ones. */
export function noOrderYet(scope: Locator): Locator {
  return unitGroup(scope, "No order yet");
}

/** No order yet's Tick all: a tick box at its heading's left, named with how many it ticks ("Tick all 5"). */
export function tickAllBox(scope: Locator): Locator {
  return noOrderYet(scope).getByRole("button", { name: /^Tick all \d+$/ });
}

/** Presses Tick all in No order yet unless it is on (opening a place ticks nothing). */
export async function tickAll(page: Page): Promise<void> {
  const all = tickAllBox(cardHost(page));
  if ((await all.getAttribute("aria-pressed")) !== "true") await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
}

/**
 * In the open place card, presses Move or attack and waits for its list of targets. Unless told
 * otherwise, it first ticks every unit on the ground there.
 */
export async function chooseMove(page: Page, { tick = true }: { readonly tick?: boolean } = {}): Promise<void> {
  if (tick) await tickAll(page);
  await cardHost(page)
    .getByRole("button", { exact: true, name: t("card.rowMove") })
    .click();
  await expect(cardHost(page).getByRole("list", { name: /^Move from / })).toBeVisible();
}

/**
 * From a list of targets, picks the row of this place, which gives the order at once, and waits for the card's word that it was given.
 */
export async function giveOrderTo(page: Page, place: string): Promise<void> {
  const card = cardHost(page);
  await card
    .locator(".pick-list")
    .getByRole("button", { name: new RegExp(`^${place}\\b`) })
    .first()
    .click();
  await expect(card.getByRole("status")).toContainText(place);
}

/** End turn opens the Orders list; Send orders, its last button, ends the turn. */
export async function sendOrders(page: Page): Promise<void> {
  await page.getByRole("button", { exact: true, name: "End" }).click();
  const orders = page.getByRole("complementary", { exact: true, name: "Orders" });
  await orders.getByRole("button", { exact: true, name: "Send" }).click();
  await expect(orders).toHaveCount(0);
}

/** Ends the turn and waits for the results screen, which opens on the Report card. */
export async function endTurn(page: Page): Promise<void> {
  await sendOrders(page);
  await expect(page.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeAttached();
  await expect(cardHost(page)).toBeVisible();
}
