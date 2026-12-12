import { expect, type Page, test } from "@playwright/test";

const centreOf = async (page: Page, role: "button" | "heading", name: string): Promise<number> => {
  const box = await page.getByRole(role, { exact: true, name }).boundingBox();
  if (box === null) throw new Error(`${name} is not on screen`);
  return box.x + box.width / 2;
};

for (const size of [
  { height: 800, width: 1440 },
  { height: 390, width: 844 },
  { height: 844, width: 390 }
]) {
  test(`the menu is one centred column at ${String(size.width)}x${String(size.height)}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("./");
    await expect(page.getByRole("button", { exact: true, name: "Local" })).toBeVisible();
    expect(Math.abs((await centreOf(page, "button", "Local")) - size.width / 2)).toBeLessThanOrEqual(2);
    expect(Math.abs((await centreOf(page, "heading", "Spirit of Hegemony")) - size.width / 2)).toBeLessThanOrEqual(2);
  });
}

test.describe("on a touch screen", () => {
  for (const size of [
    { height: 844, width: 390 },
    { height: 640, width: 320 }
  ]) {
    test.describe(`${String(size.width)}x${String(size.height)}`, () => {
      test.use({ hasTouch: true, isMobile: true, viewport: size });

      test("every menu button is at least 56 px tall", async ({ page }) => {
        await page.goto("./");
        for (const name of ["Local", "Tutorial", "Settings", "Credits"]) {
          const box = await page.getByRole("button", { exact: true, name }).boundingBox();
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
        }
        if (size.width === 390) {
          await expect(page.getByRole("button", { exact: true, name: "Credits" })).toBeInViewport({ ratio: 1 });
        }
      });
    });
  }
});

test("Credits opens closed, and Software lists React", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Credits" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Credits" })).toBeVisible();
  await expect(page.locator("details.credit-section")).not.toHaveCount(0);
  await expect(page.locator("details.credit-section[open]")).toHaveCount(0);
  await page.getByRole("heading", { level: 2, name: "Software" }).click();
  await expect(page.getByText(/^react \d/)).toBeVisible();
});

test("Settings has Back at the top and no Credits", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("button", { exact: true, name: "Credits" })).toHaveCount(0);
  const back = await page.getByRole("button", { exact: true, name: "Back" }).boundingBox();
  const heading = await page.getByRole("heading", { level: 1, name: "Settings" }).boundingBox();
  expect(back?.y ?? 0).toBeLessThan(heading?.y ?? 0);
  await page.getByRole("button", { exact: true, name: "Back" }).click();
  await expect(page.getByRole("button", { exact: true, name: "Local" })).toBeVisible();
});
