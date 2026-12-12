import { expect, test } from "@playwright/test";
import { cardHost, endTurn, fold, giveOrderTo, openFold, selectTerritory, startGame } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/card";

// Europe 1805's sea zones: a zone is a place with a card of its own, and a ship can sail into one.

const europe = "Europe, September 1805";

test.describe("Sea zones on Europe 1805", () => {
  test("a zone's card shows the fleet in it as Ships, and none of a land place's economy", async ({ page }) => {
    await startGame(page, europe);
    await selectTerritory(page, "sea-gibraltar", { units: false });
    const card = cardHost(page);
    await expect(card.locator(".card-header h2")).toHaveText("Strait of Gibraltar"); // wording-ok: name from the scenario, not catalog wording
    // Another faction's squadron there: the Enemy forces fold has a Ships row.
    const enemy = await openFold(page, "enemy");
    await expect(enemy.getByRole("rowheader", { exact: true, name: t("card.shipsColumn") })).toBeVisible();
    // No recruitment, buildings or development to offer at sea.
    for (const section of ["recruit", "build", "district"]) await expect(fold(card, section)).toHaveCount(0);
    await expect(card.locator('[data-section="recruit"], [data-section="build"]')).toHaveCount(0);
  });

  test("a ship sails into a zone from its harbour's card, and the turn report says so", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __e2eSeed: string }).__e2eSeed = "sea";
    });
    await startGame(page, europe);
    await selectTerritory(page, "brittany");
    await page.getByRole("checkbox", { name: /Brest fleet/ }).check(); // wording-ok: unit name from the scenario
    await cardHost(page)
      .getByRole("button", { exact: true, name: t("card.rowMove") })
      .click();
    await giveOrderTo(page, "Northern Bay of Biscay"); // wording-ok: zone name from the scenario
    await endTurn(page);
    // The report names the fleet and the zone it reached.
    await expect(cardHost(page)).toContainText(/Brest fleet.*Northern Bay of Biscay/u); // wording-ok: names from the scenario
  });
});
