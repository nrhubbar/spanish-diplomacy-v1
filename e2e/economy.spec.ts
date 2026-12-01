import { expect, type Page, test } from "@playwright/test";
import { bar, cardHost, selectTerritory, startGame } from "./turn";

async function startCampaign(page: Page): Promise<void> {
  await startGame(page);
  await expect(page.locator(".map-marker").first()).toBeAttached();
}

test("the Manpower ledger takes upkeep off by unit type, and stays on the screen", async ({ page }) => {
  await startCampaign(page);
  const chip = page.getByRole("button", { name: /^Manpower/ });
  await expect(chip).toContainText("+3.3k");
  await chip.click();
  const ledger = page.locator(".resource-detail");
  await expect(ledger.getByRole("row", { name: /Upkeep 20 units/ })).toContainText("−12.9k");
  await expect(ledger.getByRole("row", { name: /Militia column, 5 at 1.5k/ })).toContainText("−7.5k");
  await ledger.getByRole("button", { name: /Upkeep/ }).click();
  await expect(ledger.getByRole("row", { name: /Militia column/ })).toBeHidden();
  const box = await ledger.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
});

test("Disband is an order for several units, with one forecast, and each place's can be taken back", async ({ page }) => {
  await startCampaign(page);
  await selectTerritory(page, "madrid");
  const card = cardHost(page);
  // The general can't disband, so he leaves the units picked first.
  await card.getByRole("button", { exact: true, name: "Choose units" }).click();
  await card.getByRole("list", { name: "Choose units" }).getByRole("button", { name: /^General / }).click();
  await expect(card.getByText("4 units picked")).toBeVisible();
  await card.getByRole("button", { exact: true, name: "Done" }).click();
  const before = await page.getByRole("button", { name: /^Manpower/ }).innerText();
  const more = card.getByRole("button", { exact: true, name: "More\u2026" });
  await more.click();
  await expect(more).toHaveCount(0);
  await card.getByRole("button", { exact: true, name: "Fewer" }).click();
  await card.getByRole("button", { exact: true, name: "More\u2026" }).click();
  await card.getByRole("button", { exact: true, name: "Disband" }).click();
  await expect(card.getByRole("heading", { name: "Disband 4 units" })).toBeVisible();
  await expect(card).toContainText("No refund.");
  await expect(card).toContainText(/Upkeep saved: [\d.]+ Funds, [\d.]+k Manpower a turn\./);
  await card.getByRole("button", { exact: true, name: "Give the order" }).click();
  await expect(card.getByRole("status")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Manpower/ })).not.toHaveText(before);
  await selectTerritory(page, "cantabria");
  await card.getByRole("button", { exact: true, name: "More\u2026" }).click();
  await card.getByRole("button", { exact: true, name: "Disband" }).click();
  await card.getByRole("button", { exact: true, name: "Give the order" }).click();
  await bar(page, "orders").click();
  const disband = card.getByRole("list", { exact: true, name: "Disband" });
  const lines = disband.getByRole("button", { name: /^Remove / });
  await expect(lines).toHaveCount(2);
  await disband.getByRole("button", { name: /^Remove .*Cantabria/ }).click();
  await expect(lines).toHaveCount(1);
  await expect(disband).toContainText("Madrid");
});

test("on a phone the place card's actions are large rows along the bottom", async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 });
  await startCampaign(page);
  await selectTerritory(page, "madrid");
  const card = cardHost(page);
  const row = card.getByRole("button", { exact: true, name: "Dig in" });
  await expect(row).toBeVisible();
  // U-2: every target 56 px.
  expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(56);
  const box = await card.boundingBox();
  const bottom = await page.locator(".bottom-bar").boundingBox();
  // It lies along the bottom, above the bottom bar, edge to edge.
  expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) - (bottom?.y ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs((box?.width ?? 0) - 390)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await row.click();
  await expect(card.getByRole("status")).toHaveText("5 units dig in.");
});

test("a general's card says what he does to the dice", async ({ page }) => {
  await startCampaign(page);
  await selectTerritory(page, "madrid");
  await cardHost(page).getByRole("list", { name: "Aircraft and generals" }).getByRole("button", { name: /^General Miaja/ }).click();
  const general = page.getByRole("complementary", { exact: true, name: "General Miaja's Headquarters" });
  await expect(general).toContainText(/battle roll of the units he leads/);
});

test("a Factory is ordered in a city for Funds and Manpower, and pays 2.3 Funds a turn", async ({ page }) => {
  await startCampaign(page);
  await selectTerritory(page, "castilla-la-mancha");
  await cardHost(page).getByRole("button", { exact: true, name: "Build" }).click();
  const albacete = cardHost(page).getByRole("list", { exact: true, name: "Albacete" });
  const factory = albacete.getByRole("listitem").filter({ hasText: /^Factory/ });
  await expect(factory).toContainText("4 Funds");
  await expect(factory).toContainText("4k Manpower");
  await expect(factory).toContainText("+2.3 Funds");
  await expect(page.getByText(/pays for itself/i)).toHaveCount(0);
  await factory.getByRole("button", { name: /^Add Factory/ }).click();
  await expect(albacete).toContainText("Ordered this turn");
  await expect(page.getByRole("button", { name: /^Funds/ })).toContainText("36");
  await expect(page.getByRole("button", { name: /^Manpower/ })).toContainText("6k");
});
