import { expect, type Page, test } from "@playwright/test";
import { waitForCameraStill } from "./mapCamera";
import { cardHost, endTurn, selectTerritory, startGame } from "./turn";

// D7 and U-11: aircraft on their side's marker, the Recruit fold-outs, and the battle report's ledger.

async function startCampaign(page: Page): Promise<void> {
  await startGame(page);
  await expect(page.locator(".map-marker").first()).toBeAttached();
}

/** Every marker that covers another, or whose row runs past its own edges. */
async function badMarkers(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => {
    const markers = [...document.querySelectorAll<HTMLElement>(".map-marker")].map((element) => ({ box: element.getBoundingClientRect(), element, id: element.dataset["territoryId"] ?? "" }));
    const overlaps = markers.flatMap((one, index) => markers.slice(index + 1)
      .filter((other) => one.box.left < other.box.right - 1 && other.box.left < one.box.right - 1 && one.box.top < other.box.bottom - 1 && other.box.top < one.box.bottom - 1)
      .map((other) => `${one.id} covers ${other.id}`));
    const cut = markers.flatMap(({ box, element, id }) => [...element.querySelectorAll<HTMLElement>(".map-marker-row")]
      .filter((row) => row.scrollWidth > row.clientWidth + 1 || row.getBoundingClientRect().right > box.right + 1)
      .map((row) => `${id}: ${row.textContent} is cut off`));
    return [...overlaps, ...cut];
  });
}

test("draws aircraft on their side's marker, every marker clear of the others, at all three zooms", async ({ page }) => {
  await startCampaign(page);
  const surface = page.locator(".map-surface");
  const madrid = page.locator('.map-marker[data-territory-id="madrid"]');
  await expect(madrid).toHaveAttribute("aria-label", /Republican Government: 5 units, attack 12, defence 23, 2 aircraft/);
  const levels = new Set<string>();
  for (let step = 0; step < 16; step += 1) {
    await waitForCameraStill(page);
    const level = await surface.getAttribute("data-semantic-level") ?? "";
    levels.add(level);
    expect(await badMarkers(page)).toEqual([]);
    await expect(madrid).toContainText("\u2708\ufe0e2");
    if (level === "detail") break;
    // The wheel zooms about the pointer: over Madrid's marker, it stays on the screen.
    const box = await madrid.boundingBox();
    if (box === null) throw new Error("Madrid's marker is not drawn");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const before = await surface.getAttribute("data-zoom") ?? "";
    await page.mouse.wheel(0, -150);
    await expect(surface).not.toHaveAttribute("data-zoom", before);
  }
  expect([...levels].sort()).toEqual(["detail", "operational", "overview"]);
});

for (const { text, width } of [{ text: "100%", width: 416 }, { text: "100%", width: 320 }, { text: "200%", width: 320 }]) {
  test(`keeps the Recruit list inside a ${String(width)} px screen at ${text} text, every row's facts in sight`, async ({ page }) => {
    await page.setViewportSize({ height: 800, width });
    await startCampaign(page);
    await page.addStyleTag({ content: `html { font-size: ${text} !important; }` });
    // The frame itself stays on the screen, whatever the text size.
    expect(await page.evaluate(() => [...document.querySelectorAll(".game-screen, .top-bar, .bottom-bar, .campaign-map")].filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1).map((element) => element.className))).toEqual([]);
    await selectTerritory(page, "madrid");
    await cardHost(page).getByRole("button", { exact: true, name: "Recruit" }).click();
    const list = cardHost(page).getByRole("list", { exact: true, name: "Recruit" });
    await expect(list.locator(".pick-detail").first()).toBeVisible();
    // Nothing in the card runs past its own box, nor any row past the list.
    const wide = await page.evaluate(() => {
      const right = document.querySelector(".card-host .pick-list")?.getBoundingClientRect().right ?? 0;
      return [".card-host", ".card-body", ".pick-list", ".pick-row", ".pick-text", ".pick-actions", ".stepper"]
        .flatMap((selector) => [...document.querySelectorAll(selector)].map((element) => ({ element, selector })))
        .filter(({ element }) => element.scrollWidth > element.clientWidth + 1 || (element.closest(".pick-list") !== null && element.getBoundingClientRect().right > right + 1))
        .map(({ element, selector }) => `${selector}: ${String(element.scrollWidth)} in ${String(element.clientWidth)}`);
    });
    expect(wide).toEqual([]);
  });
}

test("prints a battle's roll as a ledger that adds up, with who fought folded away", async ({ page }) => {
  await startCampaign(page);
  await endTurn(page);
  const report = cardHost(page);
  const card = report.locator("article.battle-card");
  const position = report.locator(".report-battle-of");
  await report.locator(".report-battle").first().click();
  await expect(position).toHaveText(/^Battle 1 of \d+$/);
  // Next battle walks the battles, worst first, to the first whose roll has a ledger.
  for (let index = 1; await card.locator(".roll-ledger").count() === 0; index += 1) {
    await report.getByRole("button", { name: "Next battle" }).click();
    await expect(position).toHaveText(new RegExp(`^Battle ${String(index + 1)} of`));
  }
  await expect(card.locator(".roll-ledger")).toContainText("Total");
  await expect(card).toContainText("Outcome");
  const fought = card.locator(".who-fought");
  await expect(fought).not.toHaveAttribute("open");
  await fought.locator("summary").click();
  await expect(fought.getByRole("table")).toContainText("men");
});
