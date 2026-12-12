import { expect, type Page, test } from "@playwright/test";
import { bar, cardHost, noOrderYet, openFold, selectTerritory, startGame, tickAll, topBar, unitsSection } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/buy";
import "../src/main/i18n/en/card";
import "../src/main/i18n/en/feedback";

async function startCampaign(page: Page): Promise<void> {
  await startGame(page);
  await expect(page.locator(".map-marker").first()).toBeAttached();
}

test("the Manpower ledger takes upkeep off by unit type, and stays on the screen", async ({ page }) => {
  await startCampaign(page);
  const chip = topBar(page).getByRole("button", { name: /^Manpower/ });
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

test("Disband is an order for several units, with one forecast, and each place's can be taken back", async ({
  page
}) => {
  await startCampaign(page);
  await selectTerritory(page, "madrid");
  const card = cardHost(page);
  // The general can't disband, so he is unticked after Tick all.
  await tickAll(page);
  await unitsSection(card)
    .getByRole("checkbox", { name: /^General / })
    .uncheck();
  await expect(noOrderYet(card).getByRole("heading")).toContainText("7 · 4 ticked");
  const before = await topBar(page)
    .getByRole("button", { name: /^Manpower/ })
    .innerText();
  // Disband is a row of Orders, like every other order (no More\u2026).
  await expect(card.getByRole("button", { exact: true, name: "More\u2026" })).toHaveCount(0);
  await card
    .getByRole("list", { exact: true, name: "Orders" })
    .getByRole("button", { exact: true, name: "Disband" })
    .click();
  await expect(card.getByRole("heading", { name: "Disband 4 units" })).toBeVisible();
  await expect(card).toContainText("No refund.");
  await expect(card).toContainText(/Upkeep saved: [\d.]+ Funds, [\d.]+k Manpower a turn\./);
  await card.getByRole("button", { exact: true, name: t("card.giveOrder") }).click();
  await expect(card.getByRole("status")).toBeVisible();
  await expect(topBar(page).getByRole("button", { name: /^Manpower/ })).not.toHaveText(before);
  await selectTerritory(page, "cantabria");
  await tickAll(page);
  await card
    .getByRole("list", { exact: true, name: "Orders" })
    .getByRole("button", { exact: true, name: "Disband" })
    .click();
  await card.getByRole("button", { exact: true, name: t("card.giveOrder") }).click();
  await bar(page, "orders").click();
  const disband = card.getByRole("list", { exact: true, name: "Disband" });
  const lines = disband.getByRole("button", { name: /^Remove / });
  await expect(lines).toHaveCount(2);
  await disband.getByRole("button", { name: /^Remove .*Cantabria/ }).click();
  await expect(lines).toHaveCount(1);
  await expect(disband).toContainText("Madrid");
});

test("@phone on a phone the place card's actions are large rows along the bottom", async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 });
  await startCampaign(page);
  await selectTerritory(page, "madrid");
  const card = cardHost(page);
  await tickAll(page);
  const row = card.getByRole("button", { exact: true, name: "Dig" });
  await expect(row).toBeVisible();
  // Every target 56 px on touch; 40 px with a fine pointer, as this project's.
  const fine = await page.evaluate(() => matchMedia("(pointer: fine)").matches);
  expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(fine ? 40 : 56);
  const box = await card.boundingBox();
  const bottom = await page.locator(".bottom-bar").boundingBox();
  // It lies along the bottom, above the bottom bar, edge to edge.
  expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) - (bottom?.y ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs((box?.width ?? 0) - 390)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await row.click();
  await expect(card.getByRole("status")).toHaveText(t("feedback.dugIn", { count: 5 }));
});

test("a general's card says what he does to the dice", async ({ page }) => {
  await startCampaign(page);
  await selectTerritory(page, "madrid");
  // Generals are units, each row of Units with its Details.
  const units = unitsSection(cardHost(page));
  await units.getByRole("button", { name: /^Details of General Miaja/ }).click();
  await expect(units.locator(".unit-effects")).toContainText(/battle roll of the units he leads/);
});

test("a Factory is ordered in a city for Funds and Manpower, and pays 2.3 Funds a turn", async ({ page }) => {
  await startCampaign(page);
  await selectTerritory(page, "castilla-la-mancha");
  const build = await openFold(page, "build");
  // A fold per district, all closed.
  const district = build
    .locator('details[data-section="district"]')
    .filter({ has: page.locator("summary", { hasText: "Albacete" }) });
  await expect(district).not.toHaveAttribute("open");
  await district.locator("> summary").click();
  const albacete = district.getByRole("list", { exact: true, name: t("buy.projectsLabel", { district: "Albacete" }) });
  const factory = albacete.getByRole("listitem").filter({ hasText: /Factory/ });
  await expect(factory).toContainText("4 Funds");
  await expect(factory).toContainText("4k Manpower");
  await expect(factory).toContainText("+2.3 Funds");
  await expect(page.getByText(/pays for itself/i)).toHaveCount(0);
  await factory.getByRole("button", { name: /^Add Factory/ }).click();
  // The build leads the section's queue, and its district counts it.
  await expect(build.getByRole("list", { exact: true, name: "Being built" })).toContainText("Factory");
  await expect(district.locator(".fold-count")).toHaveText("1 build");
  await expect(topBar(page).getByRole("button", { name: /^Funds/ })).toContainText("36");
  await expect(topBar(page).getByRole("button", { name: /^Manpower/ })).toContainText("6k");
});
