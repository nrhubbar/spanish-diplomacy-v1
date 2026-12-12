import { mkdirSync } from "node:fs";
import { afterMove, waitForStill } from "./settle";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { cardHost, endTurn, openFold, selectTerritory, startGame, topBar } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/manifestScreen";
import "../src/main/i18n/en/manifest";
import "../src/main/i18n/en/buy";

// The Manifest screen (manifest-ui), on the fixture scenario "Manifest Front": World opens on
// Manifest, a drawn tree to pan and zoom (or a list), the detail panel and its action; an item
// started becomes an order, is sent, and is in progress next turn. Shot at 390 Standard, 390 Large,
// 320 and 1440 into build/shots/manifest-ui/ (not committed).

const scenario = "Manifest Front (test fixture)";
const displayKey = "spanish-diplomacy.display.v1";
const out = "build/shots/manifest-ui";
/** The tree's pan and zoom, which the library writes as a transform on its viewport. */
const viewport = ".card-host .react-flow__viewport";

const settings = [
  { height: 844, label: "390-standard", mobile: true, size: "standard", tap: 56, width: 390 },
  { height: 844, label: "390-large", mobile: true, size: "large", tap: 64, width: 390 },
  { height: 640, label: "320", mobile: true, size: "standard", tap: 56, width: 320 },
  { height: 900, label: "1440", mobile: false, size: "standard", tap: 44, width: 1440 }
] as const;

async function openWorld(page: Page): Promise<Locator> {
  await topBar(page).getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await expect(host.getByRole("tab", { name: "Manifest", selected: true })).toBeVisible();
  await expect(host.getByRole("group", { name: /^Manifest tree/ })).toBeVisible();
  return host;
}

/** An item's node in the tree, by the words a screen reader says. */
const node = (host: Locator, name: string | RegExp): Locator =>
  host.getByRole("group", { name: /^Manifest tree/ }).getByRole("button", { name });

/** Brings an item into view the way the keyboard does (focus pans the tree to it), then taps it. */
async function tapItem(host: Locator, name: string | RegExp): Promise<void> {
  await node(host, name).focus();
  await node(host, name).tap();
}

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(out, { recursive: true });
  await page.screenshot({ path: `${out}/${name}.png` });
}

async function planTurn(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Plan/ }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
}

test.describe("Manifest on a phone", () => {
  test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

  test.beforeEach(async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size: "standard" }));
      },
      [displayKey] as const
    );
    await startGame(page, scenario);
  });

  test("start an item, see it in Orders, send, and see it in progress next turn", async ({ page }) => {
    let host = await openWorld(page);
    await expect(host.getByRole("list", { name: "Manifest slots" })).toContainText("Empty");
    await tapItem(host, "Foreign volunteers, available, 2 turns");
    const panel = host.getByRole("region", { name: "Foreign volunteers" });
    await expect(panel).toContainText("4 Funds");
    await panel.getByRole("button", { exact: true, name: "Start" }).tap();
    await expect(host.getByRole("button", { name: /^Slot 1: Foreign volunteers, Starts this turn/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: t("manifestScreen.takeBackLabel") })).toBeVisible();
    await expect(topBar(page)).toContainText("6");
    // In the Orders list, one line.
    await page.locator('.bottom-bar [data-bar="orders"]').click();
    const orders = page.getByRole("complementary", { exact: true, name: "Orders" });
    await expect(orders.getByRole("heading", { name: "Manifest" })).toBeVisible();
    await expect(orders).toContainText("Foreign volunteers");
    await expect(orders).toContainText("4 Funds");
    await shot(page, "orders-with-manifest");
    await endTurn(page);
    await planTurn(page);
    host = (await topBar(page).getByRole("button", { name: /World/ }).click(), cardHost(page));
    await expect(host.getByRole("list", { name: "Manifest slots" })).toContainText("1 of 2 turns");
    await expect(node(host, "Foreign volunteers, in progress, 1 of 2 turns")).toBeVisible();
  });

  test("a report line opens its item on World's Manifest tab", async ({ page }) => {
    await openWorld(page);
    await tapItem(cardHost(page), "Parade drill, available, 1 turn");
    await cardHost(page).getByRole("button", { exact: true, name: "Start" }).tap();
    await endTurn(page);
    const report = cardHost(page);
    const group = report.getByLabel(/^Red League/).locator("details.outcome-group", { hasText: "Manifest" });
    await expect(async () => {
      if (!(await group.evaluate((details) => (details as HTMLDetailsElement).open)))
        await group.locator("summary").click();
      expect(await group.evaluate((details) => (details as HTMLDetailsElement).open)).toBe(true);
    }).toPass();
    await group
      .getByRole("button", { name: /Parade drill/ })
      .first()
      .click();
    await expect(cardHost(page).getByRole("tab", { name: "Manifest", selected: true })).toBeVisible();
    await expect(cardHost(page).getByRole("region", { name: "Parade drill" })).toBeVisible();
  });

  test("a locked item says what it needs, and a closed one why", async ({ page }) => {
    const host = await openWorld(page);
    await tapItem(host, "Volunteer columns, locked");
    const panel = host.getByRole("region", { name: "Volunteer columns" });
    await expect(panel).toContainText(t("manifest.refusal.locked", { conditions: "Parade drill" }));
    await expect(panel.getByRole("button", { exact: true, name: "Start" })).toHaveCount(0);
    await shot(page, "locked-with-unmet-need");
    await tapItem(host, "Home militias, available, 1 turn");
    await host.getByRole("button", { exact: true, name: "Start" }).tap();
    await endTurn(page);
    await planTurn(page);
    await topBar(page).getByRole("button", { name: /World/ }).click();
    await tapItem(cardHost(page), "Volunteer columns, closed");
    await expect(cardHost(page).getByRole("region", { name: "Volunteer columns" })).toContainText(
      t("manifest.refusal.closed", { items: "Home militias" })
    );
    await shot(page, "closed-item");
  });

  test("a Manifest order and a Recruit share one treasury: the second is refused in place, and Remove restores it", async ({
    page
  }) => {
    const host = await openWorld(page);
    await tapItem(host, "Foreign volunteers, available, 2 turns");
    await host.getByRole("button", { exact: true, name: "Start" }).tap();
    await topBar(page).getByRole("button", { name: /World/ }).click();
    await selectTerritory(page, "westfold", { units: false });
    await openFold(page, "recruit");
    const more = cardHost(page).getByRole("button", { exact: true, name: t("buy.moreOf", { name: "Foot" }) });
    await more.click();
    // 10 Funds, 4 for the item, 4 for the first recruit: the second recruit cannot be paid.
    await expect(more).toHaveAttribute("aria-disabled", "true");
    await shot(page, "refused-recruit-after-manifest");
    await page.locator('.bottom-bar [data-bar="orders"]').click();
    const orders = page.getByRole("complementary", { exact: true, name: "Orders" });
    await expect(orders.getByRole("heading", { name: "Manifest" })).toBeVisible();
    await orders.getByRole("button", { name: /^Remove Foreign volunteers/ }).click();
    await selectTerritory(page, "westfold", { units: false });
    await openFold(page, "recruit");
    await expect(
      cardHost(page).getByRole("button", { exact: true, name: t("buy.moreOf", { name: "Foot" }) })
    ).not.toHaveAttribute("aria-disabled", "true");
  });

  test("refuses in place, with the engine's words, when the funds are spent", async ({ page }) => {
    await openWorld(page);
    await selectTerritory(page, "westfold", { units: false });
    await openFold(page, "recruit");
    const more = cardHost(page).getByRole("button", { exact: true, name: t("buy.moreOf", { name: "Foot" }) });
    await more.click();
    await more.click();
    await topBar(page).getByRole("button", { name: /World/ }).click();
    const host = cardHost(page);
    await tapItem(host, "Parade drill, available, 1 turn");
    const start = host.getByRole("button", { exact: true, name: "Start" });
    await expect(start).toHaveAttribute("aria-disabled", "true");
    await expect(host.getByRole("region", { name: "Parade drill" })).toContainText(
      t("manifest.refusal.short", { resources: "Funds" })
    );
    await shot(page, "refusal-in-place");
  });

  test("switches between the tree and a list that a keyboard reaches", async ({ page }) => {
    const host = await openWorld(page);
    await host.getByRole("button", { exact: true, name: "List" }).tap();
    const list = host.getByRole("group", { name: "Manifest items" });
    await expect(
      list.getByRole("button", { name: t("manifestScreen.spoken.open", { name: "Parade drill", turns: 1 }) })
    ).toBeVisible();
    await list
      .getByRole("button", { name: t("manifestScreen.spoken.open", { name: "Parade drill", turns: 1 }) })
      .focus();
    await page.keyboard.press("Enter");
    await host.getByRole("button", { exact: true, name: "Start" }).focus();
    await page.keyboard.press("Enter");
    await expect(host.getByRole("button", { name: t("manifestScreen.takeBackLabel") })).toBeFocused();
    await shot(page, "list-view");
    expect(await page.evaluate(() => window.localStorage.getItem("spanish-diplomacy.manifest.view.v1"))).toBe("list");
  });
});

test.describe("Manifest at 320", () => {
  test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 640, width: 320 } });

  test("an opened item is one row with its action, and Details unfolds it", async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size: "standard" }));
      },
      [displayKey] as const
    );
    await startGame(page, scenario);
    const host = await openWorld(page);
    await tapItem(host, "Parade drill, available, 1 turn");
    const panel = host.getByRole("region", { name: "Parade drill" });
    await expect(panel).toHaveAttribute("data-compact", "true");
    await expect(panel.getByRole("button", { exact: true, name: "Start" })).toBeInViewport();
    await shot(page, "320-compact-panel");
    const canvas = await host.locator(".manifest-canvas").boundingBox();
    expect(canvas?.height ?? 0).toBeGreaterThanOrEqual(150);
    await panel.getByRole("button", { name: "Details" }).tap();
    await expect(host.getByRole("region", { name: "Parade drill" })).toContainText(
      t("manifest.need.hasBuildingIn", { building: "Recruits march", territory: "step" })
    );
    await shot(page, "320-full-panel");
  });
});

for (const setting of settings) {
  test.describe(`Manifest at ${setting.label}`, () => {
    test.use({
      deviceScaleFactor: 2,
      hasTouch: setting.mobile,
      isMobile: setting.mobile,
      viewport: { height: setting.height, width: setting.width }
    });

    test(`tap sizes, no clipped text, and the shots at ${setting.label}`, async ({ browserName, page }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
        },
        [displayKey, setting.size] as const
      );
      await startGame(page, scenario);
      const host = await openWorld(page);
      await shot(page, `${setting.label}-tree-start`);
      const small = async (): Promise<readonly string[]> =>
        page.evaluate(
          (floor) =>
            Array.from(document.querySelectorAll(".card-host .manifest button, .card-host .world-tab")).flatMap(
              (element) => {
                const box = element.getBoundingClientRect();
                return box.width > 0 && (box.width < floor || box.height < floor)
                  ? [
                      `${element.getAttribute("aria-label") ?? element.textContent} ${String(Math.round(box.width))}x${String(Math.round(box.height))}`
                    ]
                  : [];
              }
            ),
          setting.mobile ? 44 : 44
        );
      expect(await small(), "buttons under 44 px").toEqual([]);
      // Zoom levels: closer shows price and arrival, farther shows shapes only.
      const tree = host.getByRole("group", { name: /^Manifest tree/ });
      // Each press is let finish: a second press during the move would start from where it is.
      // The buttons are for a mouse; the keys work everywhere (touch pinches).
      await tree.focus();
      await afterMove(page, viewport, "style", () => page.keyboard.press("+"));
      await afterMove(page, viewport, "style", () => page.keyboard.press("+"));
      await expect(tree).toHaveAttribute("data-level", "near");
      await shot(page, `${setting.label}-tree-near`);
      await host.getByRole("button", { name: t("manifestScreen.allLabel") }).click();
      await expect(tree).toHaveAttribute("data-level", "far");
      await waitForStill(page, viewport, "style");
      await shot(page, `${setting.label}-tree-far`);
      await host.getByRole("button", { name: t("manifestScreen.fitLabel") }).click();
      // The first view reads at "mid" where two columns fit and at "near" where one larger column does.
      await expect(tree).toHaveAttribute("data-level", /^(mid|near)$/);
      await waitForStill(page, viewport, "style");
      // The detail panel, and its first rows in the pane.
      await node(host, "Parade drill, available, 1 turn").focus();
      await node(host, "Parade drill, available, 1 turn").click();
      const panel = host.getByRole("region", { name: "Parade drill" });
      await expect(panel).toBeVisible();
      await expect(panel.getByRole("button", { exact: true, name: "Start" })).toBeInViewport();
      await shot(page, `${setting.label}-panel`);
      expect(await small(), "buttons under 44 px with the panel open").toEqual([]);
      await panel.getByRole("button", { exact: true, name: "Start" }).click();
      await shot(page, `${setting.label}-planned`);
    });
  });
}
