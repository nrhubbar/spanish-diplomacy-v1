import { expect, type Page, test } from "@playwright/test";
import { waitForCameraStill } from "./mapCamera";
import { startGame } from "./turn";

// Fixes 5.1: the map's small marks keep clear of names, markers print at the small text size at
// any zoom on any screen, no move prints "×N", the first prompt's place is a box, and End turn is one line.

const europe = "Europe, September 1805";
const displayKey = "spanish-diplomacy.display.v1";

interface Box {
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

/** What clashes on screen right now: marks (pips, boxes, stars, city dots) against the visible names, and stars and dots against boxes. */
async function clashes(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { bottom: r.bottom, left: r.left, right: r.right, top: r.top };
    };
    const over = (a: Box, b: Box): boolean =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const map = document.querySelector(".map-surface")?.getBoundingClientRect();
    const onScreen = (b: Box): boolean =>
      map !== undefined && b.right > map.left && b.left < map.right && b.bottom > map.top && b.top < map.bottom;
    const names = [...document.querySelectorAll(".map-territory-labels text")].map((el) => ({
      box: box(el),
      text: el.textContent
    }));
    const markers = [...document.querySelectorAll('.map-marker:not([data-level="4"])')].map((el) => ({
      box: box(el),
      id: el.getAttribute("data-territory-id")
    }));
    const stars = [...document.querySelectorAll(".sub-territory-star")].map((el) => ({ box: box(el), id: "star" }));
    const dots = [...document.querySelectorAll(".map-cities circle")].map((el) => ({ box: box(el), id: "dot" }));
    const found: string[] = [];
    for (const name of names.filter((each) => onScreen(each.box))) {
      for (const mark of [...markers, ...stars, ...dots])
        if (over(name.box, mark.box)) found.push(`${mark.id} covers the name ${name.text}`);
    }
    for (const mark of [...stars, ...dots])
      for (const marker of markers)
        if (over(mark.box, marker.box)) found.push(`${mark.id} sits under the box of ${marker.id ?? ""}`);
    return found;
  });
}

for (const [label, scenario] of [
  ["Europe 1805", europe],
  ["Spain 1936", undefined]
] as const) {
  test.describe(`@phone ${label} on a phone`, () => {
    test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

    test.beforeEach(({ browserName }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
    });

    test("no pip, box, star or city dot covers a visible name, on the first screen and zoomed", async ({ page }) => {
      await startGame(page, scenario);
      await waitForCameraStill(page);
      expect(await clashes(page), "first screen").toEqual([]);
      await page.locator(".map-surface").focus();
      for (const [key, name] of [
        ["+", "in 1"],
        ["+", "in 2"],
        ["+", "in 3"],
        ["0", "reset"],
        ["-", "out"]
      ] as const) {
        await page.keyboard.press(key);
        await waitForCameraStill(page);
        expect(await clashes(page), name).toEqual([]);
      }
    });

    test("no element on the map prints a times sign and a digit", async ({ page }) => {
      await startGame(page, scenario);
      const times = await page.evaluate(() =>
        [...document.querySelectorAll(".map-surface *")]
          .filter((el) => el.children.length === 0 && /×\s?\d/.test(el.textContent))
          .map((el) => el.textContent)
      );
      expect(times).toEqual([]);
    });
  });
}

test.describe("@phone the first prompt on Europe's phone screen", () => {
  test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

  test("names Picardy, draws it as a box in the middle of the map, with a ring big enough to see", async ({
    browserName,
    page
  }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await startGame(page, europe);
    await waitForCameraStill(page);
    await expect(page.locator(".guide-line")).toContainText("Picardy");
    const marker = page.locator('.map-marker[data-territory-id="picardy"]');
    const level = await marker.getAttribute("data-level");
    expect(Number(level), "Picardy's detail level").toBeLessThanOrEqual(2);
    const [place, ring, map] = await Promise.all([
      marker.boundingBox(),
      page.locator(".guide-ring").boundingBox(),
      page.locator(".map-surface").boundingBox()
    ]);
    expect(ring!.width).toBeGreaterThanOrEqual(76);
    expect(ring!.height).toBeGreaterThanOrEqual(76);
    const centre = { x: place!.x + place!.width / 2 - map!.x, y: place!.y + place!.height / 2 - map!.y };
    expect(Math.abs(centre.x - map!.width / 2), "Picardy is across the middle").toBeLessThan(map!.width * 0.2);
    expect(Math.abs(centre.y - map!.height / 2), "Picardy is down the middle").toBeLessThan(map!.height * 0.25);
  });
});

for (const [label, scenario] of [
  ["Europe 1805", europe],
  ["Spain 1936", undefined]
] as const) {
  test(`marker text is never under 14 px at 3440 by 1440, zoomed out, in ${label}`, async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await page.setViewportSize({ height: 1440, width: 3440 });
    await startGame(page, scenario);
    await page.locator(".map-surface").focus();
    for (const key of ["0", "-", "-", "-", "-", "-", "-", "-", "-"]) {
      await page.keyboard.press(key);
      await waitForCameraStill(page);
      const sizes = await page.evaluate(() =>
        [...document.querySelectorAll(".map-marker, .map-marker *")]
          .filter((el) => el.children.length === 0 && el.textContent.trim() !== "")
          .map((el) => Number.parseFloat(getComputedStyle(el).fontSize))
      );
      expect(sizes.length).toBeGreaterThan(0);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
    }
  });
}

for (const setting of [
  { height: 844, label: "390 Large", size: "large", width: 390 },
  { height: 640, label: "320", size: "standard", width: 320 }
] as const) {
  test(`@phone End turn stays on one line at ${setting.label}`, async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await page.setViewportSize({ height: setting.height, width: setting.width });
    await page.addInitScript(
      ([key, size]) => {
        window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
      },
      [displayKey, setting.size] as const
    );
    await startGame(page);
    const figures = await page.evaluate(() => {
      const button = document.querySelector(".bar-main > .end-turn-button");
      if (button === null) return undefined;
      const lines = new Set<number>();
      for (const node of button.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) if (rect.width > 0) lines.add(Math.round(rect.top / 4));
      }
      const other = document.querySelector('.bottom-bar [data-bar="map"]')?.getBoundingClientRect().height ?? 0;
      return {
        height: button.getBoundingClientRect().height,
        other,
        overflow: button.scrollWidth - button.clientWidth,
        textLines: lines.size
      };
    });
    expect(figures).toBeDefined();
    expect(figures!.overflow).toBeLessThanOrEqual(0);
    expect(figures!.height, "tap height kept").toBeGreaterThanOrEqual(figures!.other);
    expect(figures!.textLines, "icon and label share one line").toBe(1);
  });
}
