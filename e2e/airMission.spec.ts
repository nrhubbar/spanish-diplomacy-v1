import { expect, type Page, test } from "@playwright/test";
import { waitForCameraStill } from "./mapCamera";
import { bar, cardHost, selectTerritory, startGame } from "./turn";

// N6: a mission's target is a row of a list, or its numbered place on the map; there is no drop-down.

async function openBomber(page: Page): Promise<void> {
  await startGame(page);
  await selectTerritory(page, "madrid");
  await cardHost(page).getByRole("button", { name: /^Breguet XIX Light Bombers/ }).click();
  await expect(cardHost(page).getByRole("heading", { name: "Breguet XIX Light Bombers" })).toBeVisible();
  await cardHost(page).getByRole("button", { exact: true, name: "Fly" }).click();
  await waitForCameraStill(page);
}

const mission = (page: Page, name: string) => cardHost(page).getByRole("list", { exact: true, name: "Fly" }).getByRole("button", { name: new RegExp(`^${name}`) });

test("plans Ground Support by a tap on a numbered territory", async ({ page }) => {
  await openBomber(page);
  await mission(page, "Ground Support").click();
  const targets = cardHost(page).getByRole("list", { exact: true, name: "Ground Support" });
  await expect(targets).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveCount(0);
  // Each row's number is its place's pin on the map.
  await expect(page.locator(".pin-layer .target-pin")).not.toHaveCount(0);
  const pin = page.locator('.pin-layer .target-pin[data-territory-id="castilla-y-leon"]');
  await expect(pin).toHaveText(await targets.getByRole("button", { name: /^Castilla y León/ }).locator(".pick-number").innerText());
  await selectTerritory(page, "castilla-y-leon");
  await expect(cardHost(page).getByRole("heading", { name: "Ground Support over Castilla y León" })).toBeVisible();
  await cardHost(page).getByRole("button", { exact: true, name: "Give the order" }).click();
  await bar(page, "orders").click();
  await expect(cardHost(page).getByRole("list", { exact: true, name: "Aircraft and generals" })).toContainText(/Ground Support.*Castilla y León/);
});

test("leaves with Close, offers only ground another side holds, and raids a district", async ({ page }) => {
  await openBomber(page);
  await mission(page, "Raid").click();
  const targets = cardHost(page).getByRole("list", { exact: true, name: "Raid" });
  await expect(targets).toBeVisible();
  await cardHost(page).getByRole("button", { exact: true, name: "Close" }).click();
  await expect(cardHost(page)).toHaveCount(0);
  await expect(page.locator(".pin-layer .target-pin")).toHaveCount(0);

  await selectTerritory(page, "madrid");
  await cardHost(page).getByRole("button", { name: /^Breguet XIX Light Bombers/ }).click();
  await cardHost(page).getByRole("button", { exact: true, name: "Fly" }).click();
  await mission(page, "Raid").click();
  // A raid targets ground another side holds: the player's own Madrid is not a target, and a tap on it leaves the list.
  await expect(targets.getByRole("button", { name: /^Madrid/ })).toHaveCount(0);
  await selectTerritory(page, "madrid");
  await expect(targets).toBeVisible();
  await selectTerritory(page, "castilla-y-leon");
  await expect(cardHost(page).getByRole("heading", { name: "Which district?" })).toBeVisible();
  await cardHost(page).getByRole("button", { name: /^Burgos/ }).click();
  await expect(cardHost(page).getByRole("heading", { name: "Raid over Burgos, Castilla y León" })).toBeVisible();
  await cardHost(page).getByRole("button", { exact: true, name: "Give the order" }).click();
  await bar(page, "orders").click();
  await expect(cardHost(page).getByRole("list", { exact: true, name: "Aircraft and generals" })).toContainText(/Raid.*Burgos/);
});
