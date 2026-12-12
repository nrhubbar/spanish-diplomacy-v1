import { expect, type Locator, type Page, test } from "@playwright/test";
import { cardHost, openFold, selectTerritory, startGame } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/common";
import "../src/main/i18n/en/card";
import "../src/main/i18n/en/buy";
import "../src/main/i18n/en/unitBlock";

// Every tooltip is readable and tied to its icon. On a 390-wide phone
// each one of the place card's facts grid, the train-capacity icon of a unit that can't join a
// move, and the info pane of a unit type is opened by a tap, and must sit wholly inside the
// screen with nothing covering it (`elementFromPoint` at its centre and corners); Escape closes it.

test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

const shots = "build/e2e/tooltips";

/** Taps the icon, and checks its note: described by it, wholly on screen, and not covered. Escape closes it. */
async function readable(page: Page, trigger: Locator, words?: RegExp): Promise<void> {
  await trigger.scrollIntoViewIfNeeded();
  await trigger.tap();
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  if (words !== undefined) await expect(tip).toHaveText(words);
  await expect(trigger).toHaveAttribute("aria-describedby", (await tip.getAttribute("id")) ?? "");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const view = page.viewportSize() ?? { height: 0, width: 0 };
  const box = await tip.boundingBox();
  expect(box, "the note has a box").not.toBeNull();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(view.width);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(view.height);
  // Nothing covers it: at its centre and just inside each corner, the top element is the note.
  const covered = await tip.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const points = [
      [0.5, 0.5],
      [0.05, 0.1],
      [0.95, 0.1],
      [0.05, 0.9],
      [0.95, 0.9]
    ] as const;
    return points.filter(([x, y]) => {
      const hit = document.elementFromPoint(rect.left + rect.width * x, rect.top + rect.height * y);
      return hit === null || !el.contains(hit);
    }).length;
  });
  expect(covered, "points of the note another element covers").toBe(0);
  // Text cut off inside the note itself.
  expect(
    await tip.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(trigger).not.toHaveAttribute("aria-describedby", /.+/);
}

test("every icon of the place card's facts grid opens a note that can be read", async ({ page }) => {
  await startGame(page);
  await selectTerritory(page, "madrid", { units: false });
  const grid = cardHost(page).locator(".fact-grid");
  await expect(grid).toBeVisible();
  const icons = grid.locator(".icon-tip-button");
  const count = await icons.count();
  expect(count).toBeGreaterThan(2);
  for (let index = 0; index < count; index += 1) await readable(page, icons.nth(index));
  // One shown, for the record.
  await icons.first().tap();
  await page.screenshot({ path: `${shots}/facts-grid.png` });
});

test("a unit the trains leave behind is greyed with a train and a slash, and its note can be read", async ({
  page
}) => {
  // Madrid opens with four units and six train places; this game's stations board half as many.
  await page.route(/\/spanish-civil-war-1936\/scenario\.json/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const fewer = body
      .replace('"unitsPerLevel":2', '"unitsPerLevel":1')
      .replace('"rail-capacity","@data":{"units":2}', '"rail-capacity","@data":{"units":1}');
    expect(fewer).not.toBe(body);
    await route.fulfill({ body: fewer, response });
  });
  await startGame(page);
  await selectTerritory(page, "valencia");
  const card = cardHost(page);
  await card.getByRole("button", { exact: true, name: "Reinforce" }).click();
  await expect(card.getByRole("heading", { name: "Reinforce Valencia" })).toBeVisible();
  const madrid = card
    .locator('details.fold[data-section="force"]')
    .filter({ has: page.locator("summary", { hasText: "From Madrid" }) });
  await madrid.locator("> summary").click();
  const left = madrid.locator("li[data-blocked='rail']");
  await expect(left).not.toHaveCount(0);
  await expect(left.first().getByRole("checkbox")).toBeDisabled();
  const icon = left.first().getByRole("button", { name: t("unitBlock.railFull", { territory: "Can't join: Madrid" }) });
  await expect(icon.locator("svg[data-icon='block-rail']")).toBeVisible();
  await readable(page, icon, /^Madrid is out of train capacity$/u);
  await icon.scrollIntoViewIfNeeded();
  await icon.tap();
  await page.screenshot({ path: `${shots}/train-capacity.png` });
  await page.keyboard.press("Escape");
  // Its info pane has the reason as a row.
  await left
    .first()
    .getByRole("button", { name: /^Details of / })
    .click();
  await expect(left.first().locator("tr[data-stat='blocked']")).toContainText(
    t("unitBlock.railFull", { territory: "Madrid" })
  );
});

test("a unit type's and a building's info pane fit the screen, scroll inside, and keep the list where it was", async ({
  page
}) => {
  await startGame(page);
  await selectTerritory(page, "madrid", { units: false });
  const card = cardHost(page);
  const recruit = await openFold(page, "recruit");
  const list = recruit.getByRole("list", { name: t("buy.typesLabel") });
  const before = await list.boundingBox();
  const info = recruit.getByRole("button", { name: t("card.moreOf", { name: "Artillery group" }) });
  await info.scrollIntoViewIfNeeded();
  const where = await list.boundingBox();
  await info.tap();
  const pane = page.getByRole("dialog", { name: "Artillery group" });
  await expect(pane).toBeVisible();
  expect(await list.boundingBox()).toEqual(where);
  expect(before).not.toBeNull();
  const view = page.viewportSize() ?? { height: 0, width: 0 };
  const box = await pane.boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(view.width);
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(view.height);
  // Every row's words are inside the pane's width: nothing is cut off sideways.
  expect(
    await pane.evaluate(
      (el) => Array.from(el.querySelectorAll("th, td")).filter((cell) => cell.scrollWidth > cell.clientWidth + 1).length
    )
  ).toBe(0);
  await expect(pane.getByRole("table", { name: "Artillery group" })).toContainText("Bonus");
  await readable(page, pane.getByRole("button", { name: t("common.iconTip", { name: "Cost" }) }), /Cost/u);
  await page.screenshot({ path: `${shots}/unit-info-pane.png` });
  await pane.getByRole("button", { name: "Close" }).tap();
  await expect(pane).toHaveCount(0);
  await expect(info).toBeFocused();
  expect(await list.boundingBox()).toEqual(where);
  // A building's, from the first district's list.
  const build = await openFold(page, "build");
  const district = await openFold(page, "district", build);
  const building = district.getByRole("button", { name: /^More about / }).first();
  await building.scrollIntoViewIfNeeded();
  await building.tap();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("table")).toContainText("Build time");
  const sheetBox = await sheet.boundingBox();
  expect(sheetBox?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((sheetBox?.x ?? 0) + (sheetBox?.width ?? 0)).toBeLessThanOrEqual(view.width);
  expect((sheetBox?.y ?? 0) + (sheetBox?.height ?? 0)).toBeLessThanOrEqual(view.height);
  await page.screenshot({ path: `${shots}/building-info-pane.png` });
  // Escape closes the pane and leaves the card as it was.
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(card).toBeVisible();
});
