import { expect, type Page, test } from "@playwright/test";
import { waitForCameraStill } from "./mapCamera";
import { bar, cardHost, noOrderYet, selectTerritory, startGame } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/card";

// A mission's target is a row of a list, or its numbered place on the map; there is no drop-down.
// An aircraft is a unit, ticked in Units; its missions are rows of Orders (no Fly).
// Those rows sit in No order yet, under its units.
// A tap on a target gives the mission at once.

/** Opens Madrid and ticks its bomber in No order yet, whose order rows then offer its missions. */
async function tickBomber(page: Page): Promise<void> {
  await selectTerritory(page, "madrid");
  await noOrderYet(cardHost(page))
    .getByRole("checkbox", { name: /^Breguet XIX Light Bombers/ })
    .check();
}

const mission = (page: Page, name: string) =>
  noOrderYet(cardHost(page))
    .getByRole("list", { exact: true, name: "Orders" })
    .getByRole("button", { name: new RegExp(`^${name}`) });

test("plans Air Support by a tap on a numbered territory", async ({ page }) => {
  await startGame(page);
  await tickBomber(page);
  await mission(page, "Support").click();
  await waitForCameraStill(page);
  const targets = cardHost(page).getByRole("list", { exact: true, name: "Air Support" });
  await expect(targets).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveCount(0);
  // Each row's number is its place's pin on the map.
  await expect(page.locator(".pin-layer .target-pin")).not.toHaveCount(0);
  const pin = page.locator('.pin-layer .target-pin[data-territory-id="castilla-y-leon"]');
  await expect(pin).toHaveText(
    await targets
      .getByRole("button", { name: /^Castilla y León/ })
      .locator(".pick-number")
      .innerText()
  );
  await selectTerritory(page, "castilla-y-leon");
  await expect(cardHost(page).getByRole("status")).toContainText("Castilla y León"); // wording-ok: name from the scenario or the app, not catalog wording
  await bar(page, "orders").click();
  await expect(cardHost(page).getByRole("list", { exact: true, name: "Command" })).toContainText(
    /Air Support.*Castilla y León/
  );
});

test("leaves with Close, offers only ground another side holds, and raids a district", async ({ page }) => {
  await startGame(page);
  await tickBomber(page);
  await mission(page, "Raid").click();
  const targets = cardHost(page).getByRole("list", { exact: true, name: "Raid" });
  await expect(targets).toBeVisible();
  await cardHost(page).getByRole("button", { exact: true, name: "Close" }).click();
  await expect(cardHost(page)).toHaveCount(0);
  await expect(page.locator(".pin-layer .target-pin")).toHaveCount(0);

  await tickBomber(page);
  await mission(page, "Raid").click();
  // A raid targets ground another side holds: the player's own Madrid is not a target, and a tap on it leaves the list.
  await expect(targets.getByRole("button", { name: /^Madrid/ })).toHaveCount(0);
  // This tap changes nothing on screen, so the helper must not wait for the card to change.
  await selectTerritory(page, "madrid", { units: false });
  await expect(targets).toBeVisible();
  await selectTerritory(page, "castilla-y-leon");
  await expect(cardHost(page).getByRole("heading", { name: "Which district?" })).toBeVisible();
  await cardHost(page)
    .getByRole("button", { name: /^Burgos/ })
    .click();
  await expect(cardHost(page).getByRole("status")).toContainText(
    t("card.titleFly", { mission: "flies", place: "Castilla y León" })
  );
  await bar(page, "orders").click();
  await expect(cardHost(page).getByRole("list", { exact: true, name: "Command" })).toContainText(/Raid.*Burgos/);
});
