import { mkdirSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { type OnlineHarness, startOnline } from "./onlineHarness";
import { waitForAnimations } from "./settle";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/online";

// Review captures of the online lobby (tag @capture, so `npm run test:e2e` skips them), on the
// local API like e2e/online.spec.ts. One test takes both sizes, because the harness's ports are
// shared; the files are named as the capture specs' are: <project>-<name>.png in build/e2e/screenshots.

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);
const other = { timeout: 60_000 };

const sizes = [
  { project: "chromium", size: { height: 800, width: 1440 } },
  { project: "mobile-chromium", size: { height: 844, width: 390 } }
] as const;

const silent = [
  {
    name: "spanish-diplomacy.audio.v1",
    value: JSON.stringify({
      levels: { effects: { muted: true }, master: { muted: true }, music: { muted: true } },
      noticeSeen: true
    })
  }
];

async function shots(page: Page, name: string): Promise<void> {
  mkdirSync("build/e2e/screenshots", { recursive: true });
  for (const { project, size } of sizes) {
    await page.setViewportSize(size);
    await waitForAnimations(page);
    await page.screenshot({ path: `build/e2e/screenshots/${project}-${name}.png` });
  }
  await page.setViewportSize(sizes[0].size);
}

test("@capture the lobby: sides, chat and ready", async ({ browser }) => {
  test.skip(test.info().project.name !== "chromium", "One run takes both sizes.");
  const harness = await startOnline();
  try {
    await lobby(browser, harness);
  } finally {
    await harness.stop();
  }
});

async function lobby(browser: Browser, harness: OnlineHarness): Promise<void> {
  const origin = new URL(harness.appUrl).origin;
  const player = async (name: string): Promise<Page> => {
    await harness.nameUser(name);
    const context = await browser.newContext({
      baseURL: harness.appUrl,
      storageState: { cookies: [], origins: [{ localStorage: silent, origin }] },
      viewport: sizes[0].size
    });
    const page = await context.newPage();
    await page.goto("./");
    await page.getByRole("button", { exact: true, name: "Online" }).click();
    await page.getByLabel("Your name").fill(name);
    await page.getByRole("button", { exact: true, name: "Login" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Your games" })).toBeVisible();
    return page;
  };
  const host = await player("alice");
  const guest = await player("bob");
  await host.getByRole("button", { exact: true, name: "New" }).click();
  await host.getByRole("button", { exact: true, name: "Create game" }).click();
  await expect(host.getByRole("tab", { exact: true, name: t("online.lobby.tabSides") })).toBeVisible();
  const code = (await host.locator(".invite-code").getAttribute("data-code")) ?? "";
  await guest.getByRole("button", { exact: true, name: t("online.games.join") }).click();
  await guest.getByLabel("Invite code").fill(code);
  await guest.getByRole("button", { exact: true, name: "Find" }).click();
  await expect(guest.getByRole("tab", { exact: true, name: t("online.lobby.tabSides") })).toBeVisible();
  await expect(host.locator('.seat-row[data-holder="player"]')).toHaveCount(1, other);
  await shots(host, "lobby-sides");

  // Two lines of chat; the host is on Sides, so the Chat tab carries the unread count.
  await guest.getByRole("tab", { exact: true, name: "Chat" }).click();
  for (const text of ["Hello", "Ready when you are"]) {
    await guest.getByPlaceholder("Message the table").fill(text);
    await guest.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(guest.getByRole("listitem").filter({ hasText: text })).toBeVisible();
  }
  await expect(host.getByRole("tab", { name: /^Chat, \d+ unread$/u })).toBeVisible(other);
  await shots(host, "lobby-chat");

  await guest.getByRole("tab", { exact: true, name: t("online.lobby.tabSides") }).click();
  await guest.getByRole("button", { exact: true, name: "Ready" }).click();
  await expect(host.getByRole("button", { exact: true, name: "Start" })).toBeEnabled(other);
  await shots(host, "lobby-ready");
}
