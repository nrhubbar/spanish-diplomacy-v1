import { expect, type Page, test } from "@playwright/test";
import {
  bar,
  cardHost,
  chooseMove,
  menuDialog,
  noOrderYet,
  selectTerritory,
  startGame,
  topBar,
  unitGroup,
  unitsSection
} from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/buy";
import "../src/main/i18n/en/feedback";
import "../src/main/i18n/en/card";
import "../src/main/i18n/en/drag";
import "../src/main/i18n/en/shell";

// Planning flows on a real page: a target's tap gives the order at once with Undo,
// Menu on its own dialog layer, and units dragged onto a place.
// Units grouped by order with Change order, and a map tap that still opens a
// place once an air mission is planned.

const routes = (page: Page) => page.locator(".map-routes .map-route");

/** A point on the screen that hits this territory and nothing else of the map's around it. */
async function pointIn(page: Page, territoryId: string): Promise<{ readonly x: number; readonly y: number }> {
  const point = await page.evaluate((id) => {
    const region = document.querySelector(`.map-region[data-territory-id="${id}"]`);
    if (region === null) return null;
    const box = region.getBoundingClientRect();
    for (let row = 1; row < 12; row += 1) {
      for (let column = 1; column < 12; column += 1) {
        const x = box.left + (box.width * column) / 12;
        const y = box.top + (box.height * row) / 12;
        const clear = [
          [0, 0],
          [-8, 0],
          [8, 0],
          [0, -8],
          [0, 8]
        ].every(
          ([dx = 0, dy = 0]) =>
            document
              .elementFromPoint(x + dx, y + dy)
              ?.closest(".map-region")
              ?.getAttribute("data-territory-id") === id
        );
        if (clear) return { x, y };
      }
    }
    return null;
  }, territoryId);
  if (point === null) throw new Error(`no clear point in ${territoryId}`);
  return point;
}

test("a tap on a target gives the order at once, and Undo takes it back (item 13)", async ({ page }) => {
  await startGame(page);
  await selectTerritory(page, "madrid");
  await chooseMove(page);
  await cardHost(page)
    .getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })
    .getByRole("button", { name: /^Castilla-La Mancha/ })
    .click();
  // No forecast and no Give the order in between: the card is Madrid's again, saying what was ordered.
  const card = page.getByRole("complementary", { exact: true, name: "Madrid" });
  await expect(card.getByRole("status")).toHaveText(t("feedback.moveGiven", { count: 5, place: "Castilla-La Mancha" }));
  await expect(card.getByRole("button", { exact: true, name: "Order" })).toHaveCount(0);
  await expect(routes(page)).toHaveCount(1);
  await expect(bar(page, "orders")).toHaveAccessibleName("Orders 5");
  await card.getByRole("button", { exact: true, name: "Undo" }).click();
  await expect(routes(page)).toHaveCount(0);
  await expect(bar(page, "orders")).toHaveAccessibleName("Orders");
  await expect(card.getByRole("button", { exact: true, name: "Undo" })).toHaveCount(0);
});

test("Menu is a dialog of its own: the focus stays inside, and Escape hands it back with the card untouched (item 9)", async ({
  page
}) => {
  await startGame(page);
  await selectTerritory(page, "madrid");
  const units = unitsSection(cardHost(page));
  const menuButton = topBar(page).getByRole("button", { exact: true, name: "Menu" });
  await expect(menuButton).toHaveAttribute("aria-haspopup", "dialog");
  await menuButton.click();
  // Named by its title, which follows the page it shows.
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  const menu = menuDialog(page);
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
  // The title takes the focus; Tab and Shift+Tab never reach the page behind, which is inert (a
  // modal dialog passes the focus through the browser's own controls at its ends).
  await expect(menu.getByRole("heading", { exact: true, name: "Menu" })).toBeFocused();
  const reached = new Set<string>();
  for (const key of [...Array<string>(12).fill("Tab"), ...Array<string>(4).fill("Shift+Tab")]) {
    await page.keyboard.press(key);
    const where = await page.evaluate(() => {
      const active = document.activeElement;
      if (active === null || active === document.body) return "outside the page";
      return active.closest("dialog.menu-dialog") === null
        ? `behind: ${active.outerHTML.slice(0, 60)}`
        : active.textContent;
    });
    expect(where).not.toMatch(/^behind/);
    reached.add(where);
  }
  // Every row of Menu's list was reached on the way.
  for (const row of [t("shell.more.settings"), t("shell.more.exit")])
    expect([...reached].some((text) => text.includes(row))).toBe(true);
  // A page and back keep the focus inside too.
  await menu.getByRole("button", { exact: true, name: "Settings" }).click();
  await expect(menu.getByRole("heading", { exact: true, name: "Settings" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(menuButton).toBeFocused();
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  // The card under it is as it was: Madrid's, its Units open.
  await expect(page.getByRole("complementary", { exact: true, name: "Madrid" })).toBeVisible();
  await expect(units).toBeVisible();
  // Opened again, it starts at its list; Close hands the focus back as Escape does.
  await menuButton.click();
  await expect(menu.getByRole("heading", { exact: true, name: "Menu" })).toBeFocused();
  await menu.getByRole("button", { exact: true, name: "Close" }).click();
  await expect(menu).toBeHidden();
  await expect(menuButton).toBeFocused();
});

test("a unit dragged from the card onto a place is ordered there at once, with Undo (item 1)", async ({
  isMobile,
  page
}) => {
  test.skip(isMobile, "A mouse drag; touch holds still first, which the unit tests cover.");
  await startGame(page);
  await selectTerritory(page, "madrid");
  const row = unitsSection(cardHost(page))
    .locator(".unit-pick")
    .filter({ has: page.getByRole("checkbox", { name: /^Covadonga/ }) });
  const from = await row.boundingBox();
  if (from === null) throw new Error("no Covadonga row");
  const to = await pointIn(page, "castilla-la-mancha");
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + from.height / 2 + 10, { steps: 4 });
  await expect(page.locator(".drag-ghost")).toHaveText(/^1 unit/);
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await expect(page.locator('.map-region[data-territory-id="castilla-la-mancha"]')).toHaveAttribute(
    "data-drop",
    "order"
  );
  await page.mouse.up();
  const status = page.locator(".drag-status");
  await expect(status).toContainText(t("drag.given", { count: 1, place: "Castilla-La Mancha" }));
  await expect(routes(page)).toHaveCount(1);
  // The drag ticked nothing on its way: Covadonga has a group of its own, and No order yet none ticked.
  await expect(unitGroup(cardHost(page), "Move to Castilla-La Mancha").getByRole("listitem")).toHaveCount(1);
  await expect(noOrderYet(cardHost(page)).getByRole("heading")).toHaveText(/^No order yet\D*6$/);
  await status.getByRole("button", { exact: true, name: "Undo" }).click();
  await expect(status).toContainText(t("drag.undone"));
  await expect(routes(page)).toHaveCount(0);
});

test("units ticked in No order yet are ordered as a group; Change order takes one back, and Undo restores it (Revision 4, item 4)", async ({
  page
}) => {
  await startGame(page);
  await selectTerritory(page, "madrid");
  const card = page.getByRole("complementary", { exact: true, name: "Madrid" });
  const none = noOrderYet(card);
  await none.getByRole("checkbox", { name: /^Covadonga/ }).check();
  await none.getByRole("checkbox", { name: /^Wad-Ras/ }).check();
  await expect(none.getByRole("heading")).toContainText("7 · 2 ticked");
  // The order rows sit under No order yet's units.
  await none
    .getByRole("list", { exact: true, name: "Orders" })
    .getByRole("button", { exact: true, name: t("card.rowMove") })
    .click();
  await cardHost(page)
    .getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })
    .getByRole("button", { name: /^Castilla y Le\u00f3n/ })
    .click();
  await expect(card.getByRole("status")).toHaveText(t("feedback.moveGiven", { count: 2, place: "Castilla y León" }));
  // The two make a group of their own, its heading with the count, the odds and Remove.
  const attack = unitGroup(card, "Attack Castilla y Le\u00f3n");
  await expect(attack.locator(".group-count")).toHaveText(/^2 \u00b7 \u2248 \d+:\d+ \u00b7 \d+%$/);
  await expect(attack.getByRole("listitem")).toHaveCount(2);
  await expect(
    attack.getByRole("button", { exact: true, name: t("buy.removeNamed", { name: "Attack Castilla y León" }) })
  ).toBeVisible();
  await expect(none.getByRole("heading")).toHaveText(/^No order yet\D*5$/);
  // Change order: Covadonga goes back to No order yet, ticked for another order.
  await attack.getByRole("button", { name: /^Change the order of Covadonga/ }).click();
  await expect(card.getByRole("status")).toHaveText(
    /^Covadonga.* has no order now\. It is ticked, ready for another\.$/
  );
  await expect(none.getByRole("checkbox", { name: /^Covadonga/ })).toBeChecked();
  await expect(none.getByRole("heading")).toContainText("6 · 1 ticked");
  await expect(attack.getByRole("listitem")).toHaveCount(1);
  await expect(bar(page, "orders")).toHaveAccessibleName("Orders 1");
  // Undo gives it its order back: two in the attack again.
  await card.getByRole("button", { exact: true, name: "Undo" }).click();
  await expect(attack.getByRole("listitem")).toHaveCount(2);
  await expect(none.getByRole("checkbox", { name: /^Covadonga/ })).toHaveCount(0);
  await expect(bar(page, "orders")).toHaveAccessibleName("Orders 2");
});

test("a tap on the map still opens a place's card once an air mission is planned (Revision 4, item 5)", async ({
  isMobile,
  page
}) => {
  test.skip(isMobile, "A mouse click; the unit tests cover touch.");
  await startGame(page);
  await selectTerritory(page, "madrid");
  const card = cardHost(page);
  await noOrderYet(card)
    .getByRole("checkbox", { name: /^Breguet XIX Light Bombers/ })
    .check();
  await card.getByRole("button", { name: /^Support/ }).click();
  await card
    .getByRole("list", { name: "Air Support" })
    .getByRole("button", { name: /^Castilla y Le\u00f3n/ })
    .click();
  await expect(card.getByRole("status")).toContainText("Castilla y Le\u00f3n"); // wording-ok: name from the scenario or the app, not catalog wording
  await expect(page.locator(".air-mission-line")).toHaveCount(1);
  await card.getByRole("button", { exact: true, name: "Close" }).click();
  await expect(cardHost(page)).toHaveCount(0);
  // The mission's line is drawn over the whole map; a real click on a place goes through it.
  await expect(page.locator(".air-mission-line")).toHaveCount(1);
  for (const [id, name] of [
    ["valencia", "Valencia"],
    ["castilla-la-mancha", "Castilla-La Mancha"]
  ] as const) {
    const point = await pointIn(page, id);
    await page.mouse.click(point.x, point.y);
    await expect(page.getByRole("complementary", { exact: true, name })).toBeVisible();
  }
});
