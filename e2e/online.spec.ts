import { mkdirSync } from "node:fs";
import { topBar } from "./turn";
import { expect, type Page, test } from "@playwright/test";
import { type OnlineHarness, startOnline } from "./onlineHarness";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/online";

// Two people play Spain 1936 online through two turns, on the local API (`npm run dev:server`'s
// code) and the app built for it (VITE_API_URL, VITE_AUTH_MODE=dev). Every wait is for something
// visible, never for time. Run: E2E_PORT=6941 npx playwright test e2e/online.spec.ts --project=chromium

test.describe.configure({ mode: "serial" });
// The local API has no socket, so the other player is noticed by the client's 20-second poll: the
// waits for the other player's move are given a long cap, and end the moment the state shows.
test.setTimeout(240_000);
const other = { timeout: 60_000 };

/** A review capture of the lobby and online screens, into build/shots/online/ (not committed). */
async function shot(page: Page, name: string): Promise<void> {
  mkdirSync("build/shots/online", { recursive: true });
  await page.screenshot({ path: `build/shots/online/${name}.png` });
}

let harness: OnlineHarness;
test.beforeAll(async () => {
  harness = await startOnline();
});
test.afterAll(async () => {
  await harness.stop();
});

const silent = [
  {
    name: "spanish-diplomacy.audio.v1",
    value: JSON.stringify({
      levels: { effects: { muted: true }, master: { muted: true }, music: { muted: true } },
      noticeSeen: true
    })
  }
];

/** End turn, then Send orders; the online game stays on the planning screen, so the wait is for the chip's count. */
async function send(page: Page, sent: number): Promise<void> {
  await page.getByRole("button", { exact: true, name: "End" }).click();
  await page
    .getByRole("complementary", { exact: true, name: "Orders" })
    .getByRole("button", { exact: true, name: "Send" })
    .click();
  await expect(page.locator(".online-chip")).toContainText(`${String(sent)} of 2 sent`, other);
}

/** Signs a dev user in. One who has no display name yet is asked for it first, as a new player is. */
async function player(
  browser: import("@playwright/test").Browser,
  name: string,
  { named = true }: { readonly named?: boolean } = {}
): Promise<Page> {
  const origin = new URL(harness.appUrl).origin;
  if (named) await harness.nameUser(name);
  const context = await browser.newContext({
    baseURL: harness.appUrl,
    storageState: { cookies: [], origins: [{ localStorage: silent, origin }] }
  });
  const page = await context.newPage();
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Online" }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { exact: true, name: "Login" }).click();
  if (!named) {
    // The name prompt comes before any online play; the name is then the user's own.
    await expect(page.getByRole("heading", { level: 1, name: t("online.name.title") })).toBeVisible();
    await page.getByRole("textbox").fill(name);
    await page.getByRole("button", { exact: true, name: t("online.name.save") }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: "Your games" })).toBeVisible();
  return page;
}

test("two players play two turns of Spain 1936 online", async ({ browser }) => {
  const alice = await player(browser, "alice", { named: false });
  const bob = await player(browser, "bob");

  // Alice makes the game.
  await expect(alice.getByText(t("online.games.empty"))).toBeVisible();
  await shot(alice, "01-your-games-empty");
  await alice.getByRole("button", { exact: true, name: "New" }).click();
  await expect(alice.getByRole("heading", { level: 1, name: "New game" })).toBeVisible();
  // The server sets the game up in the background: hold the answer a moment to see the animated loading text.
  await alice.route("**/*CreateGame*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await alice.getByRole("button", { exact: true, name: "Create game" }).click();
  await expect(alice.locator(".loading-text").first()).toBeVisible();
  await expect(alice.getByRole("tab", { exact: true, name: t("online.lobby.tabSides") })).toBeVisible();
  const code = (await alice.locator(".invite-code").getAttribute("data-code")) ?? "";
  expect(code).toMatch(/^[A-Z0-9]{8}$/u);
  await shot(alice, "02-lobby-host");

  // Bob joins with the code and lands in the lobby, on the first open side.
  await bob.getByRole("button", { exact: true, name: t("online.games.join") }).click();
  await bob.getByLabel("Invite code").fill(code);
  await bob.getByRole("button", { exact: true, name: "Find" }).click();
  await expect(bob.getByRole("tab", { exact: true, name: t("online.lobby.tabSides") })).toBeVisible();
  await expect(bob.getByText(t("online.lobby.readyHint"))).toBeVisible();
  await shot(bob, "03-lobby-guest");

  // Bob says hello on the Chat tab; Alice sees the unread count, then the line.
  await bob.getByRole("tab", { exact: true, name: "Chat" }).click();
  await bob.getByPlaceholder("Message the table").fill("Hello");
  await bob.getByRole("button", { exact: true, name: "Send" }).click();
  await expect(bob.getByRole("listitem").filter({ hasText: "Hello" })).toBeVisible();
  await expect(alice.getByRole("tab", { name: "Chat, 1 unread" })).toBeVisible(other);
  await alice.getByRole("tab", { name: /^Chat/u }).click();
  const hello = alice.getByRole("listitem").filter({ hasText: "Hello" });
  await expect(hello).toBeVisible();
  // The byline is the display name with the faction's flag in parentheses.
  await expect(hello.locator(".byline")).toContainText("bob");
  await expect(hello.locator(".byline")).toContainText(/\(.*\)/u);
  await alice.getByRole("tab", { exact: true, name: t("online.lobby.tabSides") }).click();

  // Alice sees Bob's side taken. Start waits until Bob is ready.
  await expect(alice.locator('.seat-row[data-holder="player"]')).toHaveCount(1, other);
  await expect(alice.locator('.seat-row[data-holder="player"]')).toContainText("bob");
  await shot(alice, "04-lobby-seat-taken");
  await expect(alice.getByRole("button", { exact: true, name: "Start" })).toBeDisabled();
  await bob.getByRole("tab", { exact: true, name: t("online.lobby.tabSides") }).click();
  // On a phone the Ready bar is in view with the sides listed, without scrolling.
  await bob.setViewportSize({ height: 844, width: 390 });
  await expect(bob.getByRole("button", { exact: true, name: "Ready" })).toBeInViewport();
  await bob.getByRole("button", { exact: true, name: "Ready" }).click();
  await expect(bob.getByRole("button", { exact: true, name: "Ready" })).toHaveAttribute("aria-pressed", "true");
  await bob.setViewportSize({ height: 800, width: 1440 });
  await expect(alice.getByRole("button", { exact: true, name: "Start" })).toBeEnabled(other);
  await alice.getByRole("button", { exact: true, name: "Start" }).click();
  await expect(alice.locator(".game-screen")).toBeVisible();
  await expect(bob.locator(".game-screen")).toBeVisible(other);

  // Two turns, no orders.
  for (const turn of [1, 2]) {
    await expect(topBar(alice)).toContainText(`${String(turn)} ·`);
    await send(alice, 1);
    if (turn === 1) {
      // Orders can be taken back until the turn is played: Change orders, then send again.
      await expect(alice.getByRole("button", { exact: true, name: "Sent" })).toBeVisible();
      await alice.getByRole("button", { exact: true, name: "Sent" }).click();
      await alice
        .getByRole("complementary", { exact: true, name: "Orders" })
        .getByRole("button", { exact: true, name: "Change" })
        .click();
      await expect(alice.locator(".online-chip")).toContainText("0 of 2 sent", other);
      await send(alice, 1);
    }
    await expect(bob.locator(".online-chip")).toContainText("1 of 2 sent", other);
    await bob.getByRole("button", { exact: true, name: "End" }).click();
    await bob
      .getByRole("complementary", { exact: true, name: "Orders" })
      .getByRole("button", { exact: true, name: "Send" })
      .click();
    for (const page of [alice, bob]) {
      await expect(page.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeAttached(other);
      await page.getByRole("button", { exact: true, name: "Plan" }).click();
    }
  }
  for (const page of [alice, bob]) await expect(topBar(page)).toContainText("3 ·");
  await shot(alice, "05-online-turn-3");

  // Bob's games list names the host of the game he joined.
  await bob.goto("./");
  await bob.getByRole("button", { exact: true, name: "Online" }).click();
  await expect(bob.getByRole("heading", { level: 1, name: "Your games" })).toBeVisible();
  await expect(bob.getByText(t("online.games.host", { name: "alice" }))).toBeVisible();
});
