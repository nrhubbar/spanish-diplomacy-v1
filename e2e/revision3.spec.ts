import { expect, type Locator, type Page, test } from "@playwright/test";
import { seedTrade } from "./seeds";
import { cardHost, openMenu, startGame, topBar } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/app";
import "../src/main/i18n/en/diplomacyScreen";
import "../src/main/i18n/en/home";
import "../src/main/i18n/en/shell";

// The screens Revision 3 changed, on shipped Spain 1936: Menu and Settings' Map switches, the
// Earnings sections, Credits cards, the diplomacy builder and terms table, and the buttons' words.

/** A one-word label: no spaces once trimmed. */
const oneWord = /^\S+$/u;

test.describe("Menu and Settings", () => {
  test("Menu lists Settings and Exit only, and Settings has the Map switches with Units first", async ({ page }) => {
    await startGame(page);
    const menu = await openMenu(page);
    for (const gone of ["Rules", "Legend", "Briefing", "Map layers"]) {
      await expect(menu.getByRole("button", { name: gone })).toHaveCount(0);
    }
    const settings = menu.getByRole("button", { exact: true, name: t("shell.more.settings") });
    await expect(settings).toBeVisible();
    // Settings is a row of an icon and its word.
    await expect(settings.locator("svg")).toHaveCount(1);
    await settings.click();
    const map = menu.getByRole("region", { exact: true, name: t("shell.settings.map") });
    await expect(map).toBeVisible();
    const switches = map.getByRole("switch");
    await expect(switches.first()).toHaveAccessibleName(t("shell.layer.units"));
    await expect(switches.first()).toBeChecked();
    // The presets are gone: only switches (and no radio group of layers) live in the section.
    await expect(map.getByRole("radio")).toHaveCount(0);
  });

  test("the Units switch takes the unit markers off the map and puts them back", async ({ page }) => {
    await startGame(page);
    await expect(page.locator(".map-marker").first()).toBeAttached();
    const menu = await openMenu(page);
    await menu.getByRole("button", { exact: true, name: t("shell.more.settings") }).click();
    const units = menu.getByRole("switch", { exact: true, name: t("shell.layer.units") });
    await units.uncheck();
    await expect(page.locator(".map-marker")).toHaveCount(0);
    await units.check();
    await expect(page.locator(".map-marker").first()).toBeAttached();
  });
});

test.describe("Earnings", () => {
  test("Territories and Trade are sections that fold and keep their sum, and a trade row opens its breakdown", async ({
    page
  }) => {
    await startGame(page);
    await seedTrade(page);
    await topBar(page)
      .getByRole("button", { name: /^Funds/ })
      .click();
    const ledger = page.locator(".resource-detail table.ledger");
    await expect(ledger.getByRole("caption")).toHaveText(t("app.ledger.title"));
    const territories = ledger.locator('tr[data-section="territories"]');
    const trade = ledger.locator('tr[data-section="trade"]');
    await expect(territories).toBeVisible();
    await expect(trade).toBeVisible();
    // Each section's heading is its fold, and still shows its sum when folded.
    const sum = async (row: Locator): Promise<string> => (await row.locator(".ledger-value").innerText()).trim();
    const territoriesSum = await sum(territories);
    expect(territoriesSum).not.toBe("");
    const territoryRows = ledger.locator('tr[data-kind="territory"]');
    await expect(territoryRows.first()).toBeVisible();
    const foldTerritories = territories.locator("button.ledger-fold");
    await expect(foldTerritories).toHaveAttribute("aria-expanded", "true");
    await foldTerritories.click();
    await expect(foldTerritories).toHaveAttribute("aria-expanded", "false");
    await expect(territoryRows.first()).toBeHidden();
    expect(await sum(territories)).toBe(territoriesSum);
    await foldTerritories.click();
    await expect(territoryRows.first()).toBeVisible();

    // Trade opens folded onto nothing visible; unfolding shows one row for the partner with its sum.
    const foldTrade = trade.locator("button.ledger-fold");
    await expect(foldTrade).toHaveAttribute("aria-expanded", "false");
    const tradeSum = await sum(trade);
    expect(tradeSum).not.toBe("");
    await foldTrade.click();
    await expect(foldTrade).toHaveAttribute("aria-expanded", "true");
    const partner = ledger.locator("button.ledger-partner");
    await expect(partner).toHaveCount(1);
    await expect(partner.locator("img, svg").first()).toBeVisible();
    const lines = ledger.locator('tr[data-kind="line"] .ledger-details li');
    await expect(lines.first()).toBeHidden();
    await partner.click();
    // The breakdown: share of the partner's income, when it ends, and how the two are linked.
    await expect(lines.first()).toBeVisible();
    await expect(lines.first()).toContainText("%");
    expect(await lines.count()).toBeGreaterThanOrEqual(2);
  });
});

test.describe("Credits", () => {
  test("every kind of work is a card of the same pattern: a name, then its author, then its Source", async ({
    page
  }) => {
    await page.goto("./");
    await page.getByRole("button", { exact: true, name: t("home.credits") }).click();
    await expect(page.locator("details.credit-section").first()).toBeVisible();
    const sections = page.locator("details.credit-section");
    const count = await sections.count();
    expect(count).toBeGreaterThanOrEqual(5);
    for (let at = 0; at < count; at++) await sections.nth(at).locator("> summary").click();
    for (let at = 0; at < count; at++) {
      const body = sections.nth(at).locator(".credit-body");
      const cards = body.locator("article.credit-card");
      await expect(cards.first()).toBeVisible();
      // Whatever a section holds is a card (or its one note), never a list or a table of its own.
      expect(await body.locator("> :not(article.credit-card):not(.credit-note)").count()).toBe(0);
      for (const card of await cards.all()) await expect(card.getByRole("heading", { level: 3 })).toBeVisible();
    }
    // A card with a link has the word Source for it.
    await expect(page.getByRole("link", { exact: true, name: t("home.credits.source") }).first()).toBeVisible();
  });
});

test.describe("Buttons", () => {
  test("main actions are an icon and one word, and Close is the x alone", async ({ page }) => {
    await page.goto("./");
    for (const name of ["Local", "Tutorial"]) {
      const button = page.getByRole("button", { exact: true, name });
      await expect(button).toBeVisible();
      await expect(button.locator("svg")).not.toHaveCount(0);
      expect((await button.innerText()).trim()).toMatch(oneWord);
    }
    await startGame(page);
    const end = page.getByRole("button", { exact: true, name: "End" });
    await expect(end.locator("svg")).not.toHaveCount(0);
    expect((await end.innerText()).trim()).toMatch(oneWord);
    const menu = await openMenu(page);
    const close = menu.getByRole("button", { exact: true, name: t("shell.card.close") });
    await expect(close.locator("svg")).toHaveCount(1);
    expect((await close.innerText()).trim()).toBe("");
    for (const row of await menu.locator(".more-list button").all()) {
      await expect(row.locator("svg")).not.toHaveCount(0);
      expect((await row.innerText()).trim()).toMatch(oneWord);
    }
  });
});

/** The Diplomacy tab's card for the north. */
async function openNorth(page: Page): Promise<Locator> {
  await topBar(page).getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: "Diplomacy" }).click();
  await host.getByRole("button", { name: /^Northern Insurgent Command\./ }).click();
  await expect(host.getByRole("heading", { name: "Northern Insurgent Command" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
  return host;
}

test.describe("Diplomacy", () => {
  test("the builder offers one-word kinds, picks whole territories, asks no place for Access, and shows a terms table", async ({
    page
  }) => {
    await startGame(page);
    const host = await openNorth(page);
    // Back to the list is the one word Back.
    await expect(host.getByRole("button", { exact: true, name: t("diplomacyScreen.back") })).toBeVisible();
    await host.getByRole("button", { name: t("diplomacyScreen.propose") }).click();
    await host.getByRole("button", { exact: true, name: t("diplomacyScreen.addToOffer") }).click();
    for (const kind of [
      "transfer",
      "subsidy",
      "handGround",
      "passage",
      "tradeAgreement",
      "nonAggression",
      "openBooks"
    ]) {
      const word = t(`diplomacyScreen.choice.${kind}` as "diplomacyScreen.choice.transfer");
      expect(word).toMatch(oneWord);
      await expect(host.getByRole("button", { exact: true, name: word })).toBeVisible();
    }
    // Territories: a choice of whole territories.
    await host.getByRole("button", { exact: true, name: t("diplomacyScreen.choice.handGround") }).click();
    const picker = host.getByRole("combobox", { exact: true, name: t("diplomacyScreen.territories") });
    await expect(picker).toBeVisible();
    expect(await picker.locator("option").count()).toBeGreaterThan(0);
    const before = await host.getByRole("combobox").count();
    // Access asks for no place: it adds no control beyond its own (none, with one other faction).
    await host.getByRole("button", { exact: true, name: t("diplomacyScreen.addToOffer") }).click();
    await host.getByRole("button", { exact: true, name: t("diplomacyScreen.choice.passage") }).click();
    expect(await host.getByRole("combobox").count()).toBe(before);
    // A settled treaty reads as a table of From, Gives and To.
    await host.getByRole("button", { name: t("diplomacyScreen.send") }).click();
    await expect(host.getByRole("status")).toContainText(t("diplomacyScreen.sent"));
    await host.getByRole("button", { name: /^A treaty with Northern Insurgent Command/ }).click();
    const terms = host.locator("table.dip-terms");
    await expect(terms).toBeVisible();
    for (const word of ["termFrom", "termGives", "termTo"] as const) {
      await expect(terms.getByRole("columnheader", { exact: true, name: t(`diplomacyScreen.${word}`) })).toBeVisible();
    }
    expect(await terms.locator("tbody tr").count()).toBe(2);
  });
});
