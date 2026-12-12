import { expect, test } from "@playwright/test";
import { startGame } from "./turn";

// The whole-world map has no east or west edge: dragging one way goes round the world and
// back to where it began, and where the view crosses the far side a copy of the map is drawn.

test("the world map pans round the world without end", async ({ page }) => {
  test.setTimeout(120_000);
  await startGame(page, "world-war-1938");
  const surface = page.locator(".map-surface");
  const frame = await surface.boundingBox();
  if (frame === null) throw new Error("no map");
  const y = frame.y + frame.height / 2;
  const cameraX = async (): Promise<number> => Number(await surface.getAttribute("data-camera-x"));

  const start = await cameraX();
  const seen: number[] = [start];
  let copies = 0;
  // Drag westward (the map moves right) until the camera has wrapped from the west end to the east.
  for (let drag = 0; drag < 200; drag += 1) {
    await page.mouse.move(frame.x + frame.width * 0.2, y);
    await page.mouse.down();
    await page.mouse.move(frame.x + frame.width * 0.8, y, { steps: 5 });
    await page.mouse.up();
    seen.push(await cameraX());
    copies = Math.max(copies, await page.locator(".map-world-copy").count());
    const last = seen.at(-1) ?? 0;
    const before = seen.at(-2) ?? 0;
    if (last > before) break;
  }
  const last = seen.at(-1) ?? 0;
  const before = seen.at(-2) ?? 0;
  // The camera jumped from the west end of the world to its east end, and kept on panning west.
  expect(last).toBeGreaterThan(before);
  expect(before).toBeLessThan(0);
  expect(last).toBeGreaterThan(0);
  expect(copies).toBeGreaterThan(0);
  // The map itself is still one: one tab stop and one name per place.
  await expect(page.locator(".map-world-copy [tabindex], .map-world-copy [role]")).toHaveCount(0);
});

test("holding a pan key crosses the far side of the world the short way", async ({ page }) => {
  test.setTimeout(120_000);
  await startGame(page, "world-war-1938");
  const surface = page.locator(".map-surface");
  const frame = await surface.boundingBox();
  if (frame === null) throw new Error("no map");
  const y = frame.y + frame.height / 2;
  // Dragged west until the camera is near the west end of the world.
  for (let drag = 0; drag < 200 && Number(await surface.getAttribute("data-camera-x")) > -17_000; drag += 1) {
    await page.mouse.move(frame.x + frame.width * 0.2, y);
    await page.mouse.down();
    await page.mouse.move(frame.x + frame.width * 0.8, y, { steps: 5 });
    await page.mouse.up();
  }
  await surface.focus();
  await page.evaluate(() => {
    const map = document.querySelector(".map-surface");
    const samples: number[] = [];
    Object.assign(window, { wrapSamples: samples });
    const sample = (): void => {
      samples.push(Number(map?.getAttribute("data-camera-x")));
      if (samples.length < 5000) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.keyboard.down("a");
  // Held until the camera has come out at the east end of the world.
  await page.waitForFunction(() => (window as unknown as { wrapSamples: number[] }).wrapSamples.some((x) => x > 0), {
    timeout: 90_000
  });
  await page.keyboard.up("a");
  const samples = await page.evaluate(() => (window as unknown as { wrapSamples: number[] }).wrapSamples.slice());
  // Every frame is near the far side: the camera never swept back across the world.
  expect(samples.every((x) => Math.abs(x) > 14_000)).toBe(true);
});

test("Spain's map still stops at its edge", async ({ page }) => {
  await startGame(page);
  const surface = page.locator(".map-surface");
  const frame = await surface.boundingBox();
  if (frame === null) throw new Error("no map");
  const y = frame.y + frame.height / 2;
  for (let drag = 0; drag < 15; drag += 1) {
    await page.mouse.move(frame.x + frame.width * 0.2, y);
    await page.mouse.down();
    await page.mouse.move(frame.x + frame.width * 0.8, y, { steps: 5 });
    await page.mouse.up();
  }
  const x = Number(await surface.getAttribute("data-camera-x"));
  await page.mouse.move(frame.x + frame.width * 0.2, y);
  await page.mouse.down();
  await page.mouse.move(frame.x + frame.width * 0.8, y, { steps: 5 });
  await page.mouse.up();
  await expect(surface).toHaveAttribute("data-camera-x", x.toFixed(1));
  await expect(page.locator(".map-world-copy")).toHaveCount(0);
});
