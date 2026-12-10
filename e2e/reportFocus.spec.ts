import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { bar, cardHost, endTurn, startGame } from "./turn";

// The report focus on a real report: Spain fights standing battles every turn, so the first
// turn's Report always lists battles. A place tapped on the map folds its battle open in the
// Report (each battle is a row that folds open; there is no battle view).

async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical"
  );
  expect(
    serious.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)
  ).toEqual([]);
}

interface Target {
  readonly territoryId: string;
  readonly x: number;
  readonly y: number;
}

/**
 * A battle territory to tap, and a point on the screen that hits it: its region, or its marker,
 * which is part of it. `battles` are the places of the Report's battles, worst first; the
 * later ones are tried first, so the tap opens one that is not at the top of the Report.
 */
async function battleTarget(page: Page, battles: readonly (readonly string[])[]): Promise<Target> {
  const target = await page.evaluate((list) => {
    for (const places of [...list].reverse()) {
      for (const territoryId of places) {
        const region = document.querySelector(`.map-region[data-territory-id="${territoryId}"]`);
        if (region === null) continue;
        const box = region.getBoundingClientRect();
        for (let row = 1; row < 12; row += 1) {
          for (let column = 1; column < 12; column += 1) {
            const x = box.left + (box.width * column) / 12;
            const y = box.top + (box.height * row) / 12;
            // The point and a margin around it must all hit the territory, clear of its edges.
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
                  ?.closest("[data-territory-id]")
                  ?.getAttribute("data-territory-id") === territoryId
            );
            if (clear) return { territoryId, x, y };
          }
        }
      }
    }
    return null;
  }, battles);
  if (target === null) throw new Error("no battle territory to tap on the map");
  return target;
}

test("a battle territory tapped on a real turn-1 report opens its battle card, in view (F1)", async ({ page }) => {
  await startGame(page);
  await endTurn(page);
  await expect(page.getByRole("complementary", { name: "Turn report" })).toBeVisible();
  const rows = page.locator("details.battle-card");
  await expect(rows.first()).toBeAttached();
  const battles = await rows.evaluateAll((elements) =>
    elements.map((row) => row.getAttribute("data-places")?.split(" ") ?? [])
  );

  // The map alone, as after a tap on Map: the tap must open the card by itself.
  await bar(page, "map").click();
  await expect(cardHost(page)).toHaveCount(0);
  const target = await battleTarget(page, battles);
  await page.mouse.click(target.x, target.y);

  const card = cardHost(page).locator("details.battle-card[open]");
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute("data-places", new RegExp(`(^| )${target.territoryId}( |$)`));
  await expect(page.getByRole("complementary", { name: "Turn report" })).toBeVisible();
  // Every other battle stays a row, folded shut.
  await expect(rows).toHaveCount(battles.length);
  await expect(bar(page, "report")).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".battle-card-body")).toBeInViewport();
  await expect(
    page.locator(`[data-highlight="origin"][data-territory-highlight="${target.territoryId}"]`)
  ).toBeAttached();
  await expectAccessible(page);
});
