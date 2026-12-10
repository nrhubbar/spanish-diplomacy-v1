import { expect, test } from "@playwright/test";
import { openMenu, startGame } from "./turn";

// The sliders and the mute only: nothing here listens to audio. Every other
// spec starts with sound off (playwright.config.ts); this one sets its own levels.
test("sound levels are kept in the browser, and only the menu track is asked for", async ({ page }) => {
  const music: string[] = [];
  page.on("request", (request) => {
    if (["fetch", "media"].includes(request.resourceType()) && /\.(?:ogg|m4a|mp3)/.test(request.url()))
      music.push(request.url());
  });
  await page.goto("#/settings");
  const effects = page.getByRole("slider", { name: "Effects" });
  await effects.focus();
  await effects.press("Home");
  for (let step = 0; step < 4; step += 1) await effects.press("ArrowRight");
  await expect(page.getByText("20%")).toBeVisible();
  await page.getByRole("button", { name: "Unmute master" }).click();
  await expect(page.getByRole("button", { name: "Mute master" })).toBeVisible();
  const box = await page.getByRole("button", { name: "Mute master" }).boundingBox();
  // Every tap target is 56 px high at the Standard size on touch; with a fine pointer
  // (a desktop) 40 px.
  const fine = await page.evaluate(() => matchMedia("(pointer: fine)").matches);
  expect(box?.height).toBeGreaterThanOrEqual(fine ? 40 : 56);

  await page.reload();
  await expect(page.getByRole("slider", { name: "Effects" })).toHaveValue("20");
  await expect(page.getByRole("button", { name: "Mute master" })).toBeVisible();

  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: "Credits" })).toBeVisible();
  // Outside a game only the menu's track can be heard.
  for (const url of music) expect(url).toContain("a-dragons-lullaby");
  expect(music.filter((url) => /shadows-and-dust|memories-of-stone|unraveling/.test(url))).toEqual([]);
});

test("Menu has no sound levels, and its Settings page is one tap away", async ({ page }) => {
  await startGame(page);
  const menu = await openMenu(page);
  await expect(page.getByRole("slider")).toHaveCount(0);
  await menu.getByRole("button", { exact: true, name: "Settings" }).click();
  await expect(menu.getByRole("heading", { exact: true, name: "Settings" })).toBeVisible();
  await expect(menu.getByRole("slider")).toHaveCount(3);
  // The page's back link returns to Menu's list.
  await menu.getByRole("button", { exact: true, name: "Menu" }).click();
  await expect(menu.getByRole("button", { exact: true, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
});
