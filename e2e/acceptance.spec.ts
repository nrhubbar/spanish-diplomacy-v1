import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import sharp from "sharp";
import { zoomFullyOn } from "./mapCamera";
import {
  bar,
  cardHost,
  chooseMove,
  endTurn,
  giveOrderTo,
  menuDialog,
  noOrderYet,
  openMenuPage,
  selectTerritory,
  sendOrders,
  startButton,
  tickAll,
  tickAllBox,
  topBar,
  unitGroup,
  unitsSection
} from "./turn";

// User-story acceptance tests. They assert what a player sees and
// never inspect Redux state.

async function openSetup(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  await expect(page.getByRole("heading", { name: "Choose the players" })).toBeVisible();
}

async function start(page: Page): Promise<void> {
  await startButton(page).click();
}

async function mapReady(page: Page): Promise<void> {
  await expect(page.locator(".map-vector")).toBeVisible();
}

/** The card host showing the card of this title. */
const card = (page: Page, title: string) => page.getByRole("complementary", { exact: true, name: title });

/** The Orders list, from the bottom bar. */
async function ordersList(page: Page) {
  await bar(page, "orders").click();
  const orders = card(page, "Orders");
  await expect(orders).toBeVisible();
  return orders;
}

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

test("plays a mixed local and computer turn straight through to the results", async ({ page }) => {
  await openSetup(page);
  await expectAccessible(page);
  await start(page);
  await mapReady(page);
  await expect(topBar(page)).toHaveAttribute("aria-label", /Turn 1 . Late July 1936/);
  await expectAccessible(page);
  await selectTerritory(page, "madrid");
  // Opening a place ticks nothing. Madrid holds four ground armies and General Miaja,
  // whom Tick all ticks; its two aircraft fly on their own. All
  // seven wait in No order yet, which counts the ticked once one is (the compact pass).
  const waiting = noOrderYet(card(page, "Madrid")).getByRole("heading");
  await expect(waiting).toHaveText(/^No order yet\D*7$/);
  await tickAll(page);
  await expect(waiting).toContainText("7 · 5 ticked");
  await expectAccessible(page);
  await chooseMove(page, { tick: false });
  await expectAccessible(page);
  await giveOrderTo(page, "Castilla-La Mancha");
  // The card is the place's again; Units has a group for the order given, its five units under it.
  await expect(unitGroup(card(page, "Madrid"), "Move to Castilla-La Mancha").getByRole("listitem")).toHaveCount(5);
  // End turn opens the Orders list: Madrid's armies have their order, the rest are still to do.
  await page.getByRole("button", { exact: true, name: "End turn" }).click();
  const orders = card(page, "Orders");
  await expect(orders.getByRole("list", { name: "Moves" })).toContainText("Madrid to Castilla-La Mancha");
  await expect(orders.getByRole("list", { name: "Still to do" })).toBeVisible();
  await expectAccessible(page);
  await orders.getByRole("button", { exact: true, name: "Send orders" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeAttached();
  await mapReady(page);
  const report = card(page, "Turn report");
  await expect(report.getByRole("heading", { name: "What happened" })).toBeVisible();
  await expectAccessible(page);
  // Spain fights standing battles every turn, so the first report always lists battles. The
  // worst one's card, folded open with every explanation open, is checked as well.
  const battle = report.locator("details.battle-card").first();
  await battle.locator("> summary").click();
  await expect(battle.locator(".battle-card-body")).toBeVisible();
  await battle.locator("details").evaluateAll((elements) => {
    for (const element of elements) if (element instanceof HTMLDetailsElement) element.open = true;
  });
  await expect(battle.locator("details.battle-rule").first()).toHaveAttribute("open", "");
  await expectAccessible(page);
  await page.getByRole("button", { exact: true, name: "Start planning" }).click();
  await mapReady(page);
  await expect(topBar(page)).toHaveAttribute("aria-label", /Turn 2 . Early August 1936/);
});

test("writes the odds approximately on the targets, the forecast and the Orders list (A1, A2)", async ({ page }) => {
  await openSetup(page);
  await start(page);
  await mapReady(page);
  await selectTerritory(page, "madrid");
  await chooseMove(page);
  // Madrid's armies would meet the Northern command in Castilla y Le\u00f3n.
  const odds = /^\u2248 \d+:\d+ \u00b7 \d+%$/;
  const row = cardHost(page)
    .getByRole("list", { name: "Move from Madrid" })
    .getByRole("button", { name: /^Castilla y Le\u00f3n/ });
  await expect(row.locator(".odds-tag")).toHaveText(odds);
  await expectAccessible(page);
  // The tap gives the order at once; the odds were on the row.
  await row.click();
  await expect(card(page, "Madrid").getByRole("status")).toContainText("Castilla y Le\u00f3n");
  // The order's group in Units carries the same odds in its heading.
  await expect(unitGroup(card(page, "Madrid"), "Attack Castilla y Le\u00f3n").locator(".group-count")).toHaveText(
    /^5 \u00b7 \u2248 \d+:\d+ \u00b7 \d+%$/
  );
  await expect((await ordersList(page)).getByRole("list", { name: "Moves" })).toContainText(
    /Madrid to Castilla y Le\u00f3n.*\u2248 \d+:\d+ \u00b7 \d+%/
  );
  // What the odds are made of is one line of the Rules, in Menu.
  const menu = await openMenuPage(page, "Rules");
  await expect(menu).toContainText("Attack against defence gives the odds.");
  await expectAccessible(page);
});

test("keeps the Briefing in Menu, and stays accessible (B1, B4)", async ({ page }) => {
  await openSetup(page);
  await start(page);
  await mapReady(page);
  // The map alone at rest, even on turn 1.
  await expect(cardHost(page)).toHaveCount(0);
  const briefing = await openMenuPage(page, "Briefing");
  await expect(briefing.getByRole("heading", { name: "Objective" })).toBeVisible();
  await expect(briefing.getByRole("heading", { name: "Intelligence report" })).toBeVisible();
  // Goals: the Briefing lists the side's goal, each condition with its tick, beside the territories meter.
  const goal = briefing.locator(".goal-list li");
  await expect(goal).toHaveCount(2);
  await expect(goal.nth(0)).toContainText("hold 10 territories");
  await expect(goal.nth(1)).toContainText("Madrid");
  await expect(briefing.getByRole("meter", { name: /^Territories: \d+ held, 10 of 18 needed$/ })).toBeAttached();
  await expectAccessible(page);
  // The back link returns to Menu's list; Close shuts Menu and leaves the map alone.
  await briefing.getByRole("button", { exact: true, name: "Menu" }).click();
  await expect(briefing.getByRole("button", { exact: true, name: "Briefing" })).toBeVisible();
  await briefing.getByRole("button", { exact: true, name: "Close" }).click();
  await expect(menuDialog(page)).toBeHidden();
  await expect(cardHost(page)).toHaveCount(0);
  await selectTerritory(page, "madrid");
  await expect(card(page, "Madrid").getByRole("heading", { name: "Madrid" })).toBeVisible();
});

test("passes the device privately between three local players", async ({ page }) => {
  await openSetup(page);
  await page.locator("#actor-north").selectOption("local-human");
  await page.locator("#actor-south").selectOption("local-human");
  await start(page);
  for (const [name, next] of [
    ["Republican Government", "Northern Insurgent Command"],
    ["Northern Insurgent Command", "Southern Insurgent Command"]
  ] as const) {
    await expect(page.getByRole("heading", { name: `Pass to ${name}` })).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("button", { name: `Continue to ${name}` }).click();
    await mapReady(page);
    await sendOrders(page);
    await expect(page.getByRole("heading", { name: `Pass to ${next}` })).toBeVisible();
    await expect(page.getByText(`${name} has submitted its orders`)).toBeVisible();
  }
  await page.getByRole("button", { name: "Continue to Southern Insurgent Command" }).click();
  await endTurn(page);
});

test("gives two colocated armies different destinations", async ({ page }) => {
  await openSetup(page);
  await start(page);
  await mapReady(page);
  await selectTerritory(page, "madrid");
  const madrid = card(page, "Madrid");
  const covadonga = unitsSection(madrid).getByRole("checkbox", { name: /^Covadonga/ });
  const waiting = noOrderYet(madrid).getByRole("heading");
  // Every unit on the ground but Covadonga: Tick all, then untick it in No order yet.
  await tickAll(page);
  await covadonga.uncheck();
  await expect(waiting).toContainText("7 · 4 ticked");
  await chooseMove(page, { tick: false });
  await giveOrderTo(page, "Castilla-La Mancha");
  // The order given unticks them all and takes them to their own group; Covadonga alone goes elsewhere.
  await expect(waiting).toHaveText(/^No order yet\D*3$/);
  await covadonga.check();
  await expect(waiting).toContainText("3 · 1 ticked");
  await chooseMove(page, { tick: false });
  await giveOrderTo(page, "Castilla y Le\u00f3n");
  const moves = (await ordersList(page)).getByRole("list", { name: "Moves" });
  await expect(moves).toContainText("Madrid to Castilla-La Mancha");
  await expect(moves).toContainText("Madrid to Castilla y Le\u00f3n");
});

test("ends the fixture scenario in victory and blocks the next turn", async ({ page }) => {
  await openSetup(page);
  await page.getByLabel("Scenario").selectOption("tiny-front");
  await expect(page.getByRole("heading", { name: "Blue Union" })).toBeVisible();
  // A second local player who holds keeps the outcome independent of computer play and dice.
  await page.locator("#actor-blue").selectOption("local-human");
  await start(page);
  await page.getByRole("button", { name: "Continue to Red League" }).click();
  await mapReady(page);
  await selectTerritory(page, "westfold");
  await chooseMove(page);
  await giveOrderTo(page, "Lowlands");
  await sendOrders(page);
  await page.getByRole("button", { name: "Continue to Blue Union" }).click();
  await mapReady(page);
  await sendOrders(page);
  await expect(page.getByRole("heading", { level: 1, name: "Red League wins" })).toBeAttached();
  await expect(page.getByRole("button", { name: /^Plan turn/ })).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("button", { exact: true, name: "New campaign" }).click();
  await expect(page.getByRole("heading", { name: "Choose the players" })).toBeVisible();
});

test("plays a turn with the keyboard alone (B3)", async ({ page }) => {
  await openSetup(page);
  await startButton(page).focus();
  await page.keyboard.press("Enter");
  await mapReady(page);
  await selectTerritory(page, "madrid");
  const madrid = card(page, "Madrid");
  // Units is open from the start, and Tick all is a toggle like any other button.
  await tickAllBox(madrid).focus();
  await page.keyboard.press("Enter");
  await madrid.getByRole("button", { exact: true, name: "Move or attack" }).focus();
  await page.keyboard.press("Enter");
  // Focus moves into the new card instead of being lost with the button that opened it.
  await expect(cardHost(page).locator(":focus")).toHaveCount(1);
  // A target's row gives the order at once.
  await cardHost(page)
    .getByRole("list", { name: "Move from Madrid" })
    .getByRole("button", { name: /^Castilla-La Mancha/ })
    .focus();
  await page.keyboard.press("Enter");
  await expect(cardHost(page).locator(":focus")).toHaveCount(1);
  await expect(madrid.getByRole("status")).toHaveText("5 units ordered to Castilla-La Mancha.");
  // No zoom buttons: the map takes plus and minus.
  const surface = page.locator(".map-surface");
  await surface.focus();
  await page.keyboard.press("+");
  await expect(surface).toHaveAttribute("data-zoom", "1.25");
  await page.getByRole("button", { exact: true, name: "End turn" }).focus();
  await page.keyboard.press("Enter");
  const orders = card(page, "Orders");
  await expect(orders.getByRole("list", { name: "Moves" })).toContainText("Madrid to Castilla-La Mancha");
  await orders.getByRole("button", { exact: true, name: "Send orders" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeAttached();
});

test("moves the Army of Africa across the Strait (B1, OD-7)", async ({ page }) => {
  await openSetup(page);
  await page.locator("#actor-republic").selectOption("computer");
  await page.locator("#actor-south").selectOption("local-human");
  await start(page);
  await mapReady(page);
  await selectTerritory(page, "ceuta");
  await chooseMove(page);
  await expect(page.locator('[data-highlight="destination"][data-territory-highlight="andalucia"]')).toBeAttached();
  await giveOrderTo(page, "Andaluc\u00eda");
  await expect((await ordersList(page)).getByRole("list", { name: "Moves" })).toContainText("Ceuta to Andaluc\u00eda");
  await endTurn(page);
  const report = card(page, "Turn report");
  // The player's own side's lines are under its own heading.
  const own = report.getByRole("region", { name: /^Southern Insurgent Command \(you\)/ });
  await expect(
    own
      .getByText(
        /Tercio Legion No\. 2 \(Banderas IV-VI\).*(reinforced Andaluc\u00eda from Ceuta|Ceuta to Andaluc\u00eda)/
      )
      .first()
  ).toBeAttached();
  await expect(report.getByText(/impossible order/)).toHaveCount(0);
});

test("shimmers the targets in gold, and holds still for reduced motion", async ({ page }) => {
  await openSetup(page);
  await start(page);
  await mapReady(page);
  await selectTerritory(page, "madrid");
  await chooseMove(page);
  const glint = page.locator('[data-highlight="destination"] .map-highlight-glint').first();
  await expect(glint).toHaveCSS("animation-name", "destination-glint-core");
  await expect(page.locator('[data-highlight="origin"] .map-highlight-glint')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(glint).toHaveCSS("animation-name", "none");
  await cardHost(page).getByRole("button", { exact: true, name: "Close" }).click();
  await expect(page.locator('[data-highlight="destination"]')).toHaveCount(0);
});

test("pans and zooms without scrolling the page", async ({ page, isMobile }) => {
  test.skip(isMobile, "Mouse wheel and drag are desktop inputs; touch is covered separately.");
  await openSetup(page);
  await start(page);
  await mapReady(page);
  const map = page.getByRole("application", { name: /map/ });
  const box = await map.boundingBox();
  if (box === null) throw new Error("map has no box");
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => map.getAttribute("data-zoom")).not.toBe("1.00");
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  const before = await map.getAttribute("data-camera-x");
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 3 + 120, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(map).not.toHaveAttribute("data-camera-x", before ?? "");
  await expect(page.getByRole("heading", { name: "Madrid" })).toHaveCount(0);
});

test("pinches to zoom with real touch events", async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== "chromium" || !isMobile, "CDP touch emulation is Chromium-only.");
  await openSetup(page);
  await start(page);
  await mapReady(page);
  const map = page.getByRole("application", { name: /map/ });
  const box = await map.boundingBox();
  if (box === null) throw new Error("map has no box");
  const cdp = await page.context().newCDPSession(page);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 3;
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", spread: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      touchPoints:
        type === "touchEnd"
          ? []
          : [
              { id: 1, x: cx - spread, y: cy },
              { id: 2, x: cx + spread, y: cy }
            ],
      type
    });
  await touch("touchStart", 30);
  for (const spread of [45, 60, 80, 100]) await touch("touchMove", spread);
  await touch("touchEnd", 0);
  await expect.poll(async () => Number(await map.getAttribute("data-zoom"))).toBeGreaterThan(1.5);
});

test("falls back to the flat map when WebGL is unavailable", async ({ page }) => {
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
  await openSetup(page);
  await start(page);
  await mapReady(page);
  await expect(page.getByText(/WebGL is unavailable|flat map/)).toBeVisible();
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "image-fallback");
  await expect(page.locator(".terrain-fallback")).toBeVisible();
});

test("falls back to the flat map when the WebGL context is lost", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "WEBGL_lose_context is exercised in Chromium.");
  await openSetup(page);
  await start(page);
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
  await page.evaluate(() => {
    const canvas = document.querySelector("canvas.terrain-canvas");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no terrain canvas");
    const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-renderer", "image-fallback");
  await expect(page.getByText(/Showing the flat map/)).toBeVisible();
});

test("draws the relief coastline exactly under the region coastline at full zoom", async ({ page }) => {
  await openSetup(page);
  await start(page);
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-refined", "true", { timeout: 15000 });
  await zoomFullyOn(page, "Valencia");
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-detail", "shown", { timeout: 15000 });
  // Leave only the relief visible; the vector layer keeps its geometry for the measurements.
  await page.addStyleTag({
    content: ".map-vector, .marker-layer, .pin-layer, .card-host { visibility: hidden !important; }"
  });
  // Two frames, so the hidden layers are gone from the screenshot.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(resolve);
        });
      })
  );

  // Points 1.2 km either side of the bound regions' coastline, in screen pixels. A misregistration
  // of a texel or two would leave land color on the sea side or sea color on the land side.
  const pairs = await page.evaluate(() => {
    const svg = document.querySelector("svg.map-vector");
    const surface = document.querySelector(".map-surface")?.getBoundingClientRect();
    if (!(svg instanceof SVGSVGElement) || surface === undefined) throw new Error("no map");
    const matrix = svg.getScreenCTM();
    if (matrix === null) throw new Error("no screen transform");
    const regions = [...svg.querySelectorAll("path.map-region")].filter(
      (path): path is SVGPathElement => path instanceof SVGPathElement
    );
    const inAnyRegion = (point: DOMPoint): boolean => regions.some((region) => region.isPointInFill(point));
    const onScreen = (point: DOMPoint): boolean =>
      point.x > surface.left + 20 &&
      point.x < surface.right - 20 &&
      point.y > surface.top + 20 &&
      point.y < surface.bottom - 20;
    const found: { land: { x: number; y: number }; sea: { x: number; y: number } }[] = [];
    for (const path of regions) {
      const length = path.getTotalLength();
      for (let distance = 0; distance < length && found.length < 60; distance += 3) {
        const a = path.getPointAtLength(distance);
        const b = path.getPointAtLength(Math.min(length, distance + 0.5));
        const size = Math.hypot(b.x - a.x, b.y - a.y);
        if (size === 0) continue;
        const normal = { x: -(b.y - a.y) / size, y: (b.x - a.x) / size };
        const at = (offset: number): DOMPoint => new DOMPoint(a.x + normal.x * offset, a.y + normal.y * offset);
        const side = path.isPointInFill(at(1.2)) ? 1 : -1;
        const land = at(1.2 * side);
        const sea = at(-1.2 * side);
        // Skip capes, spits, lagoons, and estuaries: each probe must sit at least 1 km from any other shore.
        const around = (centre: DOMPoint): DOMPoint[] =>
          Array.from(
            { length: 8 },
            (_, index) =>
              new DOMPoint(centre.x + Math.cos((index * Math.PI) / 4), centre.y + Math.sin((index * Math.PI) / 4))
          );
        if (!around(land).every((point) => path.isPointInFill(point)) || around(sea).some(inAnyRegion)) continue;
        const landOnScreen = land.matrixTransform(matrix);
        const seaOnScreen = sea.matrixTransform(matrix);
        if (!onScreen(landOnScreen) || !onScreen(seaOnScreen)) continue;
        found.push({ land: { x: landOnScreen.x, y: landOnScreen.y }, sea: { x: seaOnScreen.x, y: seaOnScreen.y } });
      }
    }
    return found;
  });
  expect(pairs.length).toBeGreaterThanOrEqual(20);

  const scale = await page.evaluate(() => window.devicePixelRatio);
  const { data, info } = await sharp(await page.screenshot())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const color = ({ x, y }: { x: number; y: number }): [number, number, number] => {
    const offset = (Math.round(y * scale) * info.width + Math.round(x * scale)) * info.channels;
    return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0];
  };
  // Baked land is warm (red over blue); the baked sea is cool (blue over red).
  const agreeing = pairs.filter(({ land, sea }) => {
    const [landRed, , landBlue] = color(land);
    const [seaRed, , seaBlue] = color(sea);
    return landRed > landBlue && seaBlue - seaRed > 10;
  });
  expect(agreeing.length / pairs.length).toBeGreaterThanOrEqual(0.95);
});

test("keeps marker text legible at the operational zoom (V5, U-3)", async ({ page }) => {
  await openSetup(page);
  await start(page);
  await expect(page.locator(".map-vector")).toBeVisible();
  const surface = page.locator(".map-surface");
  await surface.focus();
  for (let step = 0; step < 2; step += 1) await page.keyboard.press("+");
  await expect(surface).toHaveAttribute("data-semantic-level", "operational");
  // Nothing smaller than the small text size, 14 px.
  const size = await page
    .locator(".map-marker-row")
    .first()
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThanOrEqual(14);
});

test("keeps the relief it has when the detailed picture cannot be loaded", async ({ page }) => {
  await page.route(/iberia-relief-detail[^?]*\.webp$/, (route) => route.abort());
  await openSetup(page);
  await start(page);
  const terrain = page.locator(".terrain-layer");
  await expect(terrain).toHaveAttribute("data-refined", "true", { timeout: 15000 });
  await zoomFullyOn(page, "Valencia");
  await expect(terrain).toHaveAttribute("data-detail", "failed", { timeout: 15000 });
  await expect(terrain).toHaveAttribute("data-refined", "true");
  await expect(terrain).toHaveAttribute("data-renderer", "webgl");
  await expect(page.getByText(/could not be loaded/)).toHaveCount(0);
});

test("is refined without the detailed picture where the browser saves data", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true } });
  });
  await openSetup(page);
  await start(page);
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-refined", "true", { timeout: 15000 });
  await expect(page.locator(".terrain-layer")).toHaveAttribute("data-detail", "waiting");
});

test("reports missing terrain textures and keeps the game playable", async ({ page }) => {
  // Abort the image requests only, not Vite's dev-mode `?url` module for the same file.
  await page.route(/iberia-relief-[^?]*\.webp$/, (route) => route.abort());
  await openSetup(page);
  await start(page);
  await mapReady(page);
  await expect(page.getByText(/could not be loaded/)).toBeVisible();
  await selectTerritory(page, "madrid");
  await expect(card(page, "Madrid").getByRole("heading", { name: "Madrid" })).toBeVisible();
});

test("guards direct routes and keeps settings accessible", async ({ page }) => {
  for (const path of ["./#/orders", "./#/handoff", "./#/resolution", "./#/game-over"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible();
  }
  await expectAccessible(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expectAccessible(page);
});
