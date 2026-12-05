import { expect, test } from "@playwright/test";
import { waitForCameraStill } from "./mapCamera";
import { openMenu, startButton, startGame, cardHost } from "./turn";

// Resource checks: P5 (Revision 5, section 8.3) and the element ceiling at rest (Milestone 4,
// U-36). No test here measures time: the timed budgets (P2, P3 and the held-key pan, C.3) were
// removed on 2026-12-04, because a test must not assert wall-clock time (CLAUDE.md).

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "Measured in Chromium.");
});

test("P5: repeated games leave no canvases or WebGL contexts behind", async ({ page, isMobile }) => {
  test.skip(isMobile, "Measured once, on desktop.");
  // Holds on to every context, so whether each was given back never depends on when the browser
  // collects garbage, nor on how many contexts it allows.
  await page.addInitScript(() => {
    const contexts: WebGL2RenderingContext[] = [];
    Object.assign(window, { webglContexts: contexts });
    const getContext = Reflect.get(HTMLCanvasElement.prototype, "getContext") as (this: HTMLCanvasElement, ...args: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function open(this: HTMLCanvasElement, ...args: unknown[]): unknown {
      const context = getContext.apply(this, args);
      if (context instanceof WebGL2RenderingContext && !contexts.includes(context)) contexts.push(context);
      return context;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  const contexts = () => page.evaluate(() => {
    const opened = (window as unknown as { webglContexts: readonly WebGL2RenderingContext[] }).webglContexts;
    return { live: opened.filter((context) => !context.isContextLost()).length, opened: opened.length };
  });
  await page.goto("./");
  for (let cycle = 0; cycle < 20; cycle += 1) {
    await page.getByRole("button", { exact: true, name: "Create game" }).click();
    await startButton(page).click();
    await expect(page.locator(".map-vector")).toBeVisible();
    // Every fifth game draws its relief first; the others may be left before WebGL starts.
    if (cycle % 5 === 0) await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "webgl");
    const menu = await openMenu(page);
    await menu.getByRole("button", { exact: true, name: "Exit game" }).click();
    await menu.getByRole("button", { exact: true, name: "Leave" }).click();
    await expect(page.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible();
  }
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect.poll(async () => (await contexts()).live).toBe(0);
  expect((await contexts()).opened).toBeGreaterThanOrEqual(4);
});

// U-36: nothing is built while it is hidden, so the planning screen at rest (the map alone, with
// nothing chosen) holds a bounded number of elements. The ceilings sit well above today's counts
// (about 560 and 1,230 on the desktop), so only a gross regression fails: a hidden layer or list
// mounted again.
for (const { ceiling, scenario } of [{ ceiling: 900, scenario: "Spain, July 1936" }, { ceiling: 1600, scenario: "Europe, September 1805" }]) {
  test(`U-36: turn 1 at rest stays under ${String(ceiling)} elements in ${scenario}`, async ({ page }) => {
    await startGame(page, scenario);
    await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", /./, { timeout: 15000 });
    await expect(page.locator(".map-marker").first()).toBeAttached();
    await expect(cardHost(page)).toHaveCount(0);
    // Revision 3 (item 20): each turn starts zoomed in on the player's places, where district
    // names show by design (about 370 more in Europe). The ceilings are for the whole map, so the
    // count is taken after zero resets the view.
    await page.locator(".map-surface").focus();
    await page.keyboard.press("0");
    await expect(page.locator(".map-surface")).toHaveAttribute("data-zoom", "1.00");
    await waitForCameraStill(page);
    const elements = await page.evaluate(() => document.getElementsByTagName("*").length);
    console.log(`PERF-ELEMENTS ${test.info().project.name} ${scenario}: ${String(elements)}`);
    expect(elements).toBeLessThan(ceiling);
  });
}
