import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { expect, test as base } from "@playwright/test";
import { startButton } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/app";
import "../src/main/i18n/en/home";

// The installable app (card pwa). The service worker is registered in a production
// build only, so this spec serves `build/dist` with `vite preview` and skips when there is no
// build. Run `npm run build` first (the full gate order does), then:
//   npx playwright test e2e/pwa.spec.ts --project=chromium
//
// The preview server listens on a free port the operating system picks. A port derived from
// E2E_PORT was shared by every checkout and run that used the same E2E_PORT (the default most of
// them do): one run's server then answered for another's, and the first run to finish killed it
// under the other's browser, which showed as "browser context closed" in the offline start.

/** The address of this worker's own preview server; `baseURL` follows it. */
const test = base.extend<object, { site: string }>({
  baseURL: async ({ site }, provide) => {
    await provide(site);
  },
  // Playwright reads the fixtures a function wants from its first parameter, which must be a destructuring pattern, even an empty one.
  site: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const port = await new Promise<number>((done, fail) => {
        const probe = createServer();
        probe.on("error", fail);
        probe.listen(0, "127.0.0.1", () => {
          const address = probe.address();
          probe.close(() => {
            done(typeof address === "object" && address !== null ? address.port : 0);
          });
        });
      });
      const site = `http://127.0.0.1:${String(port)}/`;
      // Node runs vite directly, in a process group of its own (`npx` would be a wrapper whose death leaves the child serving for ever).
      const child = spawn(
        process.execPath,
        ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
        { detached: true, stdio: "ignore" }
      );
      const state = { exited: false };
      child.once("exit", () => {
        state.exited = true;
      });
      try {
        // No time limit of its own: a busy machine starts it slowly, and the test's timeout ends a hang. It fails at once if vite exits.
        for (let up = false; !up;) {
          if (state.exited) throw new Error("vite preview exited before it served the build");
          up = await fetch(site).then(
            (response) => response.ok,
            () => false
          );
          if (!up) await new Promise((resolve) => setTimeout(resolve, 250));
        }
        await provide(site);
      } finally {
        // The whole group, so nothing the server started outlives the run.
        if (child.pid !== undefined) {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            /* already gone */
          }
        }
      }
    },
    { scope: "worker" }
  ]
});

test.describe.configure({ mode: "serial" });
test.skip(!existsSync("build/dist/sw.js"), "needs a production build (npm run build)");
test.use({ storageState: { cookies: [], origins: [] } });

test("the manifest is linked and valid", async ({ page, request, site }) => {
  await page.goto("./");
  const href = await page.locator("link[rel=manifest]").getAttribute("href");
  expect(href).toBe("/manifest.webmanifest");
  const manifest = (await (await request.get(site + "manifest.webmanifest")).json()) as Record<string, unknown> & {
    icons: { purpose: string; sizes: string; src: string }[];
  };
  expect(manifest["name"]).toBe("Spirit of Hegemony"); // wording-ok: author or tool message, fixture or id, not player wording
  expect(manifest["short_name"]).toBe("Hegemony");
  expect(manifest["display"]).toBe("standalone");
  expect(manifest.icons.map((icon) => `${icon.purpose} ${icon.sizes}`)).toEqual([
    "any 192x192",
    "any 512x512",
    "maskable 512x512"
  ]);
  for (const icon of manifest.icons) expect((await request.get(site + icon.src.slice(1))).ok()).toBe(true);
  await expect(page.locator("meta[name=apple-mobile-web-app-capable]")).toHaveAttribute("content", "yes");
  expect((await request.get(site + "icons/apple-touch-icon.png")).ok()).toBe(true);
  await expect(page.locator("meta[name=build-commit]")).toHaveCount(1);
});

test("the service worker registers and a local game starts offline", async ({ context, page }) => {
  await page.goto("./");
  await expect(page.getByRole("button", { name: "Local" })).toBeVisible();
  // Waits for the worker to install (the whole build is cached) and take control.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = (await caches.keys())[0];
        return cache === undefined ? 0 : (await (await caches.open(cache)).keys()).length;
      })
    )
    .toBeGreaterThan(20);

  // The game's own chunk, which the first screen no longer carries, is cached too: it is what starts a game offline.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = (await caches.keys())[0];
        return cache === undefined
          ? []
          : (await (await caches.open(cache)).keys())
              .map((request) => new URL(request.url).pathname)
              .filter((path) => /\/assets\/install-[^/]+\.js$/u.test(path));
      })
    )
    .toHaveLength(1);

  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Local" }).click();
  await expect(page.getByRole("heading", { name: t("app.setup.title") })).toBeVisible();
  await startButton(page).click();
  await expect(page.locator(".map-vector")).toBeVisible();
});

test("a game that cannot be fetched says so calmly, with Try again, and Reload once it has failed twice", async ({
  browser,
  site
}) => {
  // No worker and the game's chunk refused: a first visit that went offline before anything was cached.
  const context = await browser.newContext({ baseURL: site, serviceWorkers: "block" });
  await context.route(/\/assets\/install-[^/]+\.js$/u, (route) => route.abort());
  const page = await context.newPage();
  await page.goto("./");
  await page.getByRole("button", { name: "Local" }).click();
  const note = page.getByRole("status").filter({ hasText: "could not be loaded" });
  await expect(note).toBeVisible();
  await expect(page.getByRole("heading", { name: t("home.error.title") })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  // Back online. The browser may keep a failed module fetch for the life of the page, so Reload is the way out.
  await context.unroute(/\/assets\/install-[^/]+\.js$/u);
  await page.getByRole("button", { name: "Reload" }).click();
  await page.getByRole("button", { name: "Local" }).click();
  await expect(page.getByRole("heading", { name: t("app.setup.title") })).toBeVisible();
  await context.close();
});
