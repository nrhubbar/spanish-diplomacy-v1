import { expect, type Page, test } from "@playwright/test";
import { bar, cardHost, endTurn, selectTerritory, startGame } from "./turn";

// The Recruit list: adding or taking back a unit moves nothing else in it.

async function openRecruit(page: Page, territoryId: string): Promise<void> {
  await selectTerritory(page, territoryId);
  await cardHost(page).getByRole("button", { exact: true, name: "Recruit" }).click();
  await expect(cardHost(page).getByRole("list", { exact: true, name: "Recruit" })).toBeVisible();
}

/**
 * Where every row, its text and its stepper are on the screen; or, with `row`, only the card's
 * header and that row's title and stepper: what is under and above the pressing hand.
 */
const boxes = (page: Page, row?: string): Promise<readonly string[]> => page.evaluate((only) => {
  const scope = only === undefined ? ".card-host" : `.card-host .pick-row:has([aria-label="One more ${only}"])`;
  return [...document.querySelectorAll(`.card-host .card-header, ${scope} .pick-row, ${scope} .pick-title, ${scope} .stepper, ${scope} .step-button`)]
    .filter((element) => only === undefined || !element.matches(".pick-row") || element.matches(scope))
    .map((element) => {
      const { height, width, x, y } = element.getBoundingClientRect();
      return [element.className, ...[x, y, width, height].map((value) => value.toFixed(1))].join(" ");
    });
}, row);

/** Presses a button at one point of the screen, as a hand that doesn't move does. */
async function pressAt(page: Page, name: string): Promise<() => Promise<void>> {
  const button = cardHost(page).getByRole("button", { exact: true, name });
  await button.evaluate((element) => { element.scrollIntoView({ block: "center" }); });
  const box = await button.boundingBox();
  if (box === null) throw new Error(`${name} has no box.`);
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x, at.y);
  return () => page.mouse.click(at.x, at.y);
}

/**
 * Adds infantry until no more may be recruited here, then takes it all back, checking every box
 * after each press. At the last order every row says why there are no more (a greyed control says
 * its reason in its own row), so the rows below grow then; the hand's row and all above it hold.
 */
async function fillAndEmpty(page: Page): Promise<void> {
  const unit = "Infantry regiment";
  const more = cardHost(page).getByRole("button", { exact: true, name: `One more ${unit}` });
  const count = more.locator("xpath=..").getByRole("status");
  const add = await pressAt(page, `One more ${unit}`);
  const before = await boxes(page);
  const hand = await boxes(page, unit);
  let ordered = Number(await count.innerText());
  while (await more.getAttribute("aria-disabled") !== "true") {
    await add();
    ordered += 1;
    await expect(count).toHaveText(String(ordered));
    expect(await boxes(page, unit)).toEqual(hand);
    if (await more.getAttribute("aria-disabled") !== "true") expect(await boxes(page)).toEqual(before);
  }
  expect(ordered).toBeGreaterThanOrEqual(3);
  // The last order says why there are no more, in the row's own words.
  // `has` takes a locator relative to the row, not one rooted at the card host.
  await expect(cardHost(page).locator(".pick-row").filter({ has: page.getByRole("button", { exact: true, name: `One more ${unit}` }) })).toContainText(/At most \d+ new units a turn/);
  const remove = await pressAt(page, `One fewer ${unit}`);
  const full = await boxes(page, unit);
  await remove();
  await expect(count).toHaveText(String(ordered - 1));
  expect(await boxes(page, unit)).toEqual(full);
  // Below the limit again, the reasons are gone and nothing moves while the rest is taken back.
  const open = await boxes(page);
  for (ordered -= 2; ordered >= 0; ordered -= 1) {
    await remove();
    await expect(count).toHaveText(String(ordered));
    expect(await boxes(page)).toEqual(open);
  }
}

for (const { height, name, width } of [
  { height: 800, name: "a desktop", width: 1440 },
  { height: 839, name: "a phone", width: 412 },
  { height: 720, name: "a narrow phone", width: 320 }
]) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport: { height, width } });

    test("adding and taking back units moves nothing, to the last order", async ({ page }) => {
      await startGame(page);
      await openRecruit(page, "catalunya");
      await fillAndEmpty(page);
    });

    test("adding and taking back units moves nothing with units in training", async ({ page }) => {
      await startGame(page);
      await openRecruit(page, "catalunya");
      await (await pressAt(page, "One more Infantry regiment"))();
      await endTurn(page);
      // The regiment ordered on turn 1 is in training, and the report says so.
      await expect(page.getByRole("complementary", { exact: true, name: "Turn report" }).getByText(/ began training at /).first()).toBeAttached();
      await page.getByRole("button", { exact: true, name: "Plan turn 2" }).click();
      await openRecruit(page, "catalunya");
      await fillAndEmpty(page);
    });
  });
}

test("the first order moves nothing with the list at its top, and the top bar's Funds fall at once", async ({ page }) => {
  await startGame(page);
  await openRecruit(page, "catalunya");
  const body = cardHost(page).locator(".card-body");
  await body.evaluate((element) => { element.scrollTop = 0; });
  const before = await boxes(page);
  const funds = page.getByRole("button", { name: /^Funds/ });
  const was = await funds.innerText();
  await cardHost(page).getByRole("button", { exact: true, name: "One more Infantry regiment" }).click();
  await expect(cardHost(page).getByRole("button", { exact: true, name: "One fewer Infantry regiment" })).toBeEnabled();
  expect(await body.evaluate((element) => element.scrollTop)).toBe(0);
  expect(await boxes(page)).toEqual(before);
  // The totals are the top bar's: always in sight.
  await expect(funds).not.toHaveText(was);
  await expect(funds).toBeInViewport({ ratio: 1 });
});

test("the Orders list takes back its own recruit, and the keyboard keeps its place at the last order", async ({ page }) => {
  await startGame(page);
  await openRecruit(page, "catalunya");
  const card = cardHost(page);
  await card.getByRole("button", { exact: true, name: "One more Militia column" }).click();
  const more = card.getByRole("button", { exact: true, name: "One more Infantry regiment" });
  await more.focus();
  for (let pressed = 0; pressed < 8 && await more.getAttribute("aria-disabled") !== "true"; pressed += 1) await page.keyboard.press("Enter");
  await expect(more).toHaveAttribute("aria-disabled", "true");
  await expect(more).toBeFocused();
  // Each recruit is a line of the Orders list with its own Remove.
  await bar(page, "orders").click();
  const recruits = card.getByRole("list", { exact: true, name: "Recruits" });
  await expect(recruits).toContainText("Militia column");
  await recruits.getByRole("button", { name: /^Remove .*Militia column/ }).first().click();
  await expect(recruits).not.toContainText("Militia column");
  await expect(recruits).toContainText("Infantry regiment");
});

for (const { height, text, width } of [{ height: 800, text: "100%", width: 1440 }, { height: 800, text: "100%", width: 320 }, { height: 800, text: "200%", width: 320 }]) {
  test(`nothing covers what has the focus in the Recruit list, at ${String(width)} px and ${text} text`, async ({ page }) => {
    await page.setViewportSize({ height, width });
    await startGame(page);
    await page.addStyleTag({ content: `html { font-size: ${text} !important; }` });
    await openRecruit(page, "catalunya");
    // The focused control is on top where it is drawn: no bar, header or footer covers it.
    const covered = (): Promise<string> => page.evaluate(() => {
      const on = document.activeElement;
      if (on === null || on.closest(".card-body") === null) return "";
      const box = on.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(box.height / 2, 12));
      return top !== null && (top === on || on.contains(top)) ? "" : on.outerHTML.slice(0, 80);
    });
    const list = cardHost(page).getByRole("list", { exact: true, name: "Recruit" });
    await list.getByRole("button").first().focus();
    let seen = 0;
    for (; seen < 120 && await page.evaluate(() => document.activeElement?.closest(".card-body") !== null); seen += 1) {
      expect(await covered()).toBe("");
      await page.keyboard.press("Tab");
    }
    expect(seen).toBeGreaterThan(10);
    await list.getByRole("button").last().focus();
    for (seen = 0; seen < 120 && await page.evaluate(() => document.activeElement?.closest(".card-body") !== null); seen += 1) {
      expect(await covered()).toBe("");
      await page.keyboard.press("Shift+Tab");
    }
    expect(seen).toBeGreaterThan(10);
    // The last row can be brought wholly into the card's view.
    const body = cardHost(page).locator(".card-body");
    await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    const last = await cardHost(page).locator(".pick-row").last().boundingBox();
    const view = await body.boundingBox();
    expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual((view?.y ?? 0) + (view?.height ?? 0) + 1);
  });
}
