import { expect, type Page, test } from "@playwright/test";
import { waitForCameraStill, zoomFullyIn } from "./mapCamera";
import { cardHost, chooseMove, endTurn, giveOrderTo, selectTerritory, startGame } from "./turn";

// Two planned attacks into one enemy place. From the
// district names' zoom each line carries a box with its attack; at the deepest zoom a second row
// gives the whole invasion's chance, the same on both. Captures go with the review captures.

const shots = "build/e2e/screenshots";

/** Plans the Republic's Madrid and Cantabria forces into Castilla y León, then closes the card. */
async function planTwoAttacks(page: Page): Promise<void> {
  await startGame(page);
  for (const from of ["madrid", "cantabria"]) {
    await selectTerritory(page, from);
    await chooseMove(page);
    await giveOrderTo(page, "Castilla y León");
  }
  await cardHost(page).getByRole("button", { exact: true, name: "Close" }).click();
}

/** Pans with the keyboard until the place's name (or a city's, at the deepest zoom) is near the middle of the map. */
async function centreOn(page: Page, place: string, labels = ".map-territory-labels text"): Promise<void> {
  const surface = page.locator(".map-surface");
  await surface.focus();
  for (let round = 0; round < 3; round += 1) {
    const frame = await surface.boundingBox();
    const target = await page.evaluate(
      ([name, selector]) => {
        const svg = document.querySelector("svg.map-vector");
        const text = [...document.querySelectorAll(selector)].find((element) => element.textContent === name);
        const matrix = svg instanceof SVGSVGElement ? svg.getScreenCTM() : null;
        if (!(text instanceof SVGTextElement) || matrix === null) return null;
        return new DOMPoint(Number(text.getAttribute("x")), Number(text.getAttribute("y")))
          .matrixTransform(matrix)
          .toJSON() as { x: number; y: number };
      },
      [place, labels] as const
    );
    if (frame === null || target === null) throw new Error(`no map or no ${place} label`);
    const steps = (offset: number): number => Math.round(offset / 60);
    const across = steps(frame.x + frame.width / 2 - target.x);
    const down = steps(frame.y + frame.height / 2 - target.y);
    if (across === 0 && down === 0) return;
    for (let step = 0; step < Math.abs(across); step += 1) await page.keyboard.press(across > 0 ? "a" : "d");
    for (let step = 0; step < Math.abs(down); step += 1) await page.keyboard.press(down > 0 ? "w" : "s");
    await waitForCameraStill(page);
  }
}

async function check(page: Page, name: string): Promise<void> {
  await planTwoAttacks(page);
  const surface = page.locator(".map-surface");
  const attacks = page.locator(".map-attack-routes .map-route");
  await expect(attacks).toHaveCount(2);
  await expect(page.locator(".attack-box")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/${name}-a-overview.png` });
  await surface.focus();
  while ((await surface.getAttribute("data-semantic-level")) === "overview") {
    await page.keyboard.press("+");
    await waitForCameraStill(page);
  }
  await centreOn(page, "Castilla y León");
  await expect(page.locator(".attack-box").first()).toBeVisible();
  await expect(page.locator(".attack-box-chance")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/${name}-b-district-zoom.png` });
  await zoomFullyIn(page);
  // Cantabria's line ends at Burgos; Madrid's starts at Madrid.
  const chances = page.locator(".attack-box-chance");
  const seen: string[] = [];
  for (const [city, shot] of [
    ["Burgos", "c-max-zoom-cantabria"],
    ["Madrid", "d-max-zoom-madrid"]
  ] as const) {
    await centreOn(page, city, ".map-cities text");
    await expect(chances.first()).toBeVisible();
    seen.push(...(await chances.allTextContents()));
    await page.screenshot({ path: `${shots}/${name}-${shot}.png` });
  }
  // Every line into the place shows the whole invasion's chance: the same on both.
  expect(new Set(seen).size).toBe(1);
  // Opening the place's card keeps the deepest zoom, and with it the chance.
  await selectTerritory(page, "castilla-y-leon", { units: false });
  await waitForCameraStill(page);
  expect(await surface.getAttribute("data-zoom")).toBe(await surface.getAttribute("data-max-zoom"));
}

test.describe("planned attacks on the map @capture", () => {
  test("boxes on two attack lines, and the chance at the deepest zoom", async ({ page }, testInfo) => {
    // The phone is 390 wide, the narrowest common phone the cards are measured at.
    const phone = testInfo.project.name.startsWith("mobile");
    if (phone) await page.setViewportSize({ height: 844, width: 390 });
    await check(page, `${testInfo.project.name}-60-attack-forecast`);
  });
});

test.describe("battle icons on the results map @capture", () => {
  test("a battle icon tells its result in a note on tap, and Escape closes it", async ({ page }, testInfo) => {
    const phone = testInfo.project.name.startsWith("mobile");
    if (phone) await page.setViewportSize({ height: 844, width: 390 });
    await planTwoAttacks(page);
    await endTurn(page);
    // The report card covers the map on a phone: close it to see the map.
    await cardHost(page).getByRole("button", { exact: true, name: "Close" }).click();
    const button = page.locator(".battle-icon .icon-tip-button").first();
    await expect(button).toBeVisible();
    await expect(button).toHaveAccessibleName(/^Battle for .+: \S/u);
    await button.focus();
    const note = page.getByRole("tooltip");
    await expect(note).toBeVisible();
    await expect(note).toContainText("Battle for");
    await page.screenshot({ path: `${shots}/${testInfo.project.name}-62-battle-icon-note.png` });
    await page.keyboard.press("Escape");
    await expect(note).toHaveCount(0);
  });
});
