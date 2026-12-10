import { expect, test } from "@playwright/test";
import { waitForCameraStill } from "./mapCamera";
import { startGame } from "./turn";

// Holding a pan key moves the map continuously. Assertions are tolerant on purpose: frame
// timing varies between machines and browsers, so they check shape, not pixel counts.

test("holding D pans the map right in small, steady steps (K1)", async ({ page }) => {
  await startGame(page);
  // No zoom buttons; the wheel, a trackpad or the keys zoom.
  await expect(page.getByRole("button", { name: /zoom/i })).toHaveCount(0);
  const surface = page.locator(".map-surface");
  await surface.focus();
  // Zoomed in with the wheel over the middle of the map, so a half-second pan never reaches its edge.
  const frame = await surface.boundingBox();
  if (frame === null) throw new Error("no map");
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  // A phone's screen scales the wheel's steps down, so it may take more than one.
  for (let turn = 0; turn < 10 && (await surface.getAttribute("data-semantic-level")) !== "detail"; turn += 1) {
    const before = (await surface.getAttribute("data-zoom")) ?? "";
    await page.mouse.wheel(0, -400);
    await expect(surface).not.toHaveAttribute("data-zoom", before);
  }
  await expect(surface).toHaveAttribute("data-semantic-level", "detail");
  await waitForCameraStill(page);

  await page.evaluate(() => {
    const map = document.querySelector(".map-surface");
    const samples: number[] = [];
    Object.assign(window, { panSamples: samples });
    const sample = (): void => {
      samples.push(Number(map?.getAttribute("data-camera-x")));
      if (samples.length < 600) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.keyboard.down("d");
  // Held until the camera has drawn more than ten steps, however slow the host.
  await page.waitForFunction(() => new Set((window as unknown as { panSamples: number[] }).panSamples).size > 10);
  await page.keyboard.up("d");
  await waitForCameraStill(page);
  const samples = await page.evaluate(() => (window as unknown as { panSamples: number[] }).panSamples.slice());

  const steps = samples.slice(1).map((x, index) => x - (samples[index] ?? x));
  const moving = steps.filter((step) => step !== 0);
  const total = steps.reduce((sum, step) => sum + step, 0);
  expect(total).toBeGreaterThan(0);
  // Never backwards, in several steps, and no single step carries a large share of the pan.
  expect(steps.every((step) => step >= 0)).toBe(true);
  expect(moving.length).toBeGreaterThanOrEqual(5);
  expect(Math.max(...moving)).toBeLessThan(total / 3);
  // The pan stopped with the key: the last samples hold still.
  expect(new Set(samples.slice(-3)).size).toBe(1);
});
