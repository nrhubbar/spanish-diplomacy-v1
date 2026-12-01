import { expect, test } from "@playwright/test";
import { bar, startGame } from "./turn";

// The sliders, the mute and the Credits link only: nothing here listens to audio. Every other
// spec starts with sound off (playwright.config.ts); this one sets its own levels.
test("sound levels are kept in the browser, and Credits name the music", async ({ page }) => {
  const music: string[] = [];
  page.on("request", (request) => { if (["fetch", "media"].includes(request.resourceType()) && /\.(?:ogg|m4a|mp3)/.test(request.url())) music.push(request.url()); });
  await page.goto("#/settings");
  const effects = page.getByRole("slider", { name: "Effects" });
  await effects.focus();
  await effects.press("Home");
  for (let step = 0; step < 4; step += 1) await effects.press("ArrowRight");
  await expect(page.getByText("20%")).toBeVisible();
  await page.getByRole("button", { name: "Unmute master" }).click();
  await expect(page.getByRole("button", { name: "Mute master" })).toBeVisible();
  const box = await page.getByRole("button", { name: "Mute master" }).boundingBox();
  // U-2: every tap target is 56 px both ways at the Standard size.
  expect(box?.height).toBeGreaterThanOrEqual(56);

  await page.reload();
  await expect(page.getByRole("slider", { name: "Effects" })).toHaveValue("20");
  await expect(page.getByRole("button", { name: "Mute master" })).toBeVisible();

  await page.getByRole("button", { name: "Credits" }).click();
  await expect(page.getByRole("heading", { name: "Credits" })).toBeVisible();
  await expect(page.getByText(/by Scott Buckley, released under/)).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: "Credits" })).toBeVisible();
  expect(music).toEqual([]);
});

test("More has no sound levels, and its Settings card is one tap away", async ({ page }) => {
  await startGame(page);
  await bar(page, "more").click();
  const more = page.getByRole("complementary", { name: "More" });
  await expect(more).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await more.getByRole("button", { exact: true, name: "Settings" }).click();
  const settings = page.getByRole("complementary", { name: "Settings" });
  await expect(settings.getByRole("slider")).toHaveCount(3);
  // The card's back link returns to More's list.
  await settings.getByRole("button", { exact: true, name: "More" }).click();
  await expect(more.getByRole("button", { exact: true, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
});
