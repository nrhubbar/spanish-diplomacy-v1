import { expect, test } from "@playwright/test";
import { cardHost, startGame } from "./turn";

// The first prompt: turn 1 of a fresh game rings the place that most needs orders, and a tap on it opens its card.

test("turn 1 rings Madrid with one line, and tapping Madrid opens its card and puts the prompt away", async ({
  page
}) => {
  await startGame(page);
  const line = page.locator(".guide-line");
  await expect(line).toBeVisible();
  await expect(line).toContainText("Your move");
  await expect(line).toContainText(/Madrid has \d+ units waiting\. Tap it\./);
  const ring = page.locator(".guide-ring");
  await expect(ring).toBeVisible();
  // The ring lets the tap through to Madrid's marker.
  await page.locator('.map-marker[data-territory-id="madrid"]').click();
  await expect(cardHost(page).getByRole("heading", { name: "Madrid" }).first()).toBeVisible();
  await expect(line).toHaveCount(0);
  await expect(ring).toHaveCount(0);
});
