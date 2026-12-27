import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { cardHost, endTurn } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/app";
import "../src/main/i18n/en/home";

// Smoke test against a production build, served the way `npm run personal-prod` serves it.
// Run with: npm run build, serve build/dist, then PROD_URL=http://127.0.0.1:8090/ npx playwright test e2e/production.spec.ts
const productionUrl = process.env["PROD_URL"];

/** The picker's options for the scenarios this repository ships (`src/scenarios/`), in the picker's order, by id. */
function shippedScenarioOptions(): string[] {
  const root = new URL("../src/scenarios/", import.meta.url);
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(
      (entry) =>
        JSON.parse(readFileSync(new URL(`${entry.name}/scenario.json`, root), "utf8")) as {
          readonly experimental?: boolean;
          readonly id: string;
          readonly listed?: boolean;
          readonly name: string;
        }
    )
    .filter((scenario) => scenario.listed !== false)
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map(({ experimental, name }) => (experimental === true ? t("app.setup.experimentalName", { name }) : name));
}

test("the production build plays without test fixtures or console errors", async ({ page, browserName }) => {
  test.skip(productionUrl === undefined || browserName !== "chromium", "Set PROD_URL to a served production build.");
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(productionUrl ?? "");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  await expect(page.getByRole("heading", { name: t("app.setup.title") })).toBeVisible();
  // Exactly the shipped scenarios, so no test fixture is among them, with Spain chosen.
  const scenarios = page.getByLabel("Scenario");
  await expect(scenarios.locator("option")).toHaveText(shippedScenarioOptions());
  await expect(scenarios).toHaveValue("spanish-civil-war-1936");
  await page.getByRole("button", { name: /^Start/ }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
  // A first visit is told the music is on, in a notice over the corner of the bottom bar.
  const notices = page.getByRole("complementary", { name: "Notifications" });
  await expect(notices).toContainText(t("home.notice.musicOn"));
  await notices.getByRole("button", { exact: true, name: "Dismiss" }).click();
  await expect(notices.getByText(t("home.notice.musicOn"))).toHaveCount(0);
  // One marker for each territory with forces, a row per side: sixteen on turn 1, with
  // Madrid's units as one row whose box says their attack and defence.
  await expect(page.locator(".map-marker")).toHaveCount(16);
  const madrid = page.locator('.map-marker[data-territory-id="madrid"]');
  await expect(madrid).toHaveText("12-23");
  // No zoom buttons: the plus key zooms about the middle, where Madrid stays in sight.
  const surface = page.locator(".map-surface");
  await surface.focus();
  await page.keyboard.press("+");
  await expect(surface).toHaveAttribute("data-zoom", "1.25");
  await expect(madrid).toBeVisible();
  await endTurn(page);
  await expect(cardHost(page).getByRole("heading", { name: "Turn report" })).toBeVisible();
  expect(errors).toEqual([]);
});
