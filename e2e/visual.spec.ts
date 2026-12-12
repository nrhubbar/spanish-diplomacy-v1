import { expect, type Page, test } from "@playwright/test";
import { waitForCameraStill } from "./mapCamera";
import { chooseMove, endTurn, selectTerritory, startButton, startGame } from "./turn";

// Reviewed visual baselines. Chromium on Linux only: other engines
// and operating systems raster WebGL and fonts differently, and CI runs on Linux. Refresh them
// with the "Update visual baselines" workflow (push a baselines/<name> branch), then commit the
// reviewed images in a commit of their own.

test.beforeEach(async ({ browserName, page }) => {
  test.skip(browserName !== "chromium", "Baselines are Chromium-only.");
  test.skip(process.platform !== "linux", "Baselines are Linux renders; CI checks them.");
  // They match only CI's container (its fonts), not a developer's Linux: compared in CI, or locally
  // with VISUAL=1 to look at the differences.
  test.skip(
    process.env["CI"] === undefined && process.env["VISUAL"] === undefined,
    "Baselines are CI renders; set VISUAL=1 to compare here."
  );
  // A fixed seed makes computer orders, and therefore resolution screens, deterministic.
  // Each turn's dice come from the secure source (32 bytes a draw), so it is pinned too.
  await page.addInitScript(() => {
    Math.random = () => 0.4242;
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint8Array) array.fill(0x42);
      return array;
    };
  });
});

/** Starts Spain and waits until the relief is drawn in full. */
async function startSettled(page: Page): Promise<void> {
  await startGame(page);
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-refined", "true", { timeout: 15000 });
  // Loaded after a quiet moment; waited for, so it cannot fade in between two screenshots.
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-detail", "shown", { timeout: 15000 });
}

test("setup", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  // The setup screen itself, not the loading line before it (whose dots move).
  await expect(startButton(page)).toBeVisible();
  await expect(page).toHaveScreenshot("setup.png");
});

test("planning at every zoom level", async ({ page }) => {
  await startSettled(page);
  // A turn starts zoomed in on the player's places; zero shows the whole map.
  const surface = page.locator(".map-surface");
  await surface.focus();
  await page.keyboard.press("0");
  await expect(surface).toHaveAttribute("data-zoom", "1.00");
  await waitForCameraStill(page);
  await expect(page).toHaveScreenshot("planning-overview.png");
  await selectTerritory(page, "madrid");
  await chooseMove(page);
  await expect(page).toHaveScreenshot("planning-destinations.png");
  // No zoom buttons: the plus key zooms about the middle of the map, a quarter a press.
  await surface.focus();
  for (let step = 0; step < 2; step += 1) await page.keyboard.press("+");
  await expect(surface).toHaveAttribute("data-semantic-level", "operational");
  await waitForCameraStill(page);
  await expect(page).toHaveScreenshot("planning-operational.png");
  for (let step = 0; step < 3; step += 1) await page.keyboard.press("+");
  await expect(surface).toHaveAttribute("data-semantic-level", "detail");
  await waitForCameraStill(page);
  await expect(page).toHaveScreenshot("planning-detail.png");
});

test("resolution", async ({ page }) => {
  await startSettled(page);
  await endTurn(page);
  // Plan turn 2 appears under the pointer that pressed End turn; keep hover out of the baseline.
  await page.mouse.move(0, 0);
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-refined", "true", { timeout: 15000 });
  // Loaded after a quiet moment; waited for, so it cannot fade in between two screenshots.
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-detail", "shown", { timeout: 15000 });
  await expect(page).toHaveScreenshot("resolution.png");
});

test("flat-map fallback", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      return type.startsWith("webgl")
        ? null
        : (original as (...args: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await startGame(page);
  await expect(page.locator(".terrain-fallback")).toBeVisible();
  // The flat images show while WebGL starts; wait for the fallback notice so the frame is settled.
  await expect(page.getByRole("complementary", { name: "Notifications" })).toBeVisible();
  await expect(page).toHaveScreenshot("fallback.png", { mask: [page.locator(".notification-shelf")] });
});

test.describe("on a phone", () => {
  test.use({ viewport: { height: 844, width: 390 } });

  test("menu", async ({ page }) => {
    await page.goto("./");
    await expect(page.getByRole("button", { exact: true, name: "Local" })).toBeVisible();
    await expect(page).toHaveScreenshot("menu.png");
  });

  test("credits, every section closed", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("button", { exact: true, name: "Credits" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Credits" })).toBeVisible();
    await expect(page.locator("details.credit-section[open]")).toHaveCount(0);
    await expect(page).toHaveScreenshot("credits.png");
  });
});
