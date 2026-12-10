import { expect, type Page } from "@playwright/test";

/** Waits until an element's attribute has held for five frames: a camera or a tree done moving. */
export async function waitForStill(page: Page, selector: string, attribute: string): Promise<void> {
  await expect(page.locator(selector).first()).toBeVisible();
  await page.evaluate(
    async ([css, name]) => {
      const read = (): string | null => document.querySelector(css)?.getAttribute(name) ?? null;
      let last = read();
      let still = 0;
      while (still < 5) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const now = read();
        still = now === last ? still + 1 : 0;
        last = now;
      }
    },
    [selector, attribute] as const
  );
}

/** Runs a step that moves an element, and waits until it has moved and come to rest. */
export async function afterMove(page: Page, selector: string, attribute: string, step: () => Promise<void>) {
  const before = await page.locator(selector).getAttribute(attribute);
  await step();
  await expect.poll(() => page.locator(selector).getAttribute(attribute)).not.toBe(before);
  await waitForStill(page, selector, attribute);
}

/** Waits until every animation that ends has ended (a looping pulse never does, so it is not waited for). */
export async function waitForAnimations(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
            .filter((animation) => animation.playState === "running").length
      )
    )
    .toBe(0);
}
