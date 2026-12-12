import { mkdirSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { cardHost, sendOrders, startButton, startGame, topBar } from "./turn";
import { t } from "../src/main/i18n";
import { startsWith } from "./words";
import "../src/main/i18n/en/chatScreen";
import "../src/main/i18n/en/app";
import "../src/main/i18n/en/chat";
import "../src/main/i18n/en/orders";
import "../src/main/i18n/en/card";

// Talk (chat-ui) on shipped Spain 1936, which has a voices block: open a pair with a computer, ask,
// read the answer, ask again (the same answer), the table, a group, and, through the hotseat path,
// another person's message with Mute and Report. Shot at 390 Standard, 390 Large, 320 and 1440 into
// build/shots/chat-ui/ (not committed).

const displayKey = "spanish-diplomacy.display.v1";
const out = "build/shots/chat-ui";

const settings = [
  { height: 844, label: "390-standard", mobile: true, size: "standard", width: 390 },
  { height: 844, label: "390-large", mobile: true, size: "large", width: 390 },
  { height: 640, label: "320", mobile: true, size: "standard", width: 320 },
  { height: 900, label: "1440", mobile: false, size: "standard", width: 1440 }
] as const;

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(out, { recursive: true });
  await page.screenshot({ path: `${out}/${name}.png` });
}

async function openTalk(page: Page): Promise<Locator> {
  await topBar(page).getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: "Diplomacy" }).click();
  await expect(host.getByRole("region", { name: "Talk" })).toBeVisible();
  return host;
}

async function openSouth(page: Page): Promise<Locator> {
  const host = await openTalk(page);
  await host.getByRole("button", { name: /^Southern Insurgent Command\./ }).click();
  await host.getByRole("button", { name: t("chatScreen.talkLabel", { name: "Southern Insurgent Command" }) }).click();
  await expect(host.getByRole("heading", { name: "Southern Insurgent Command" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
  return host;
}

async function ask(host: Locator, question: string | RegExp): Promise<void> {
  await host.getByRole("button", { exact: true, name: "Ask" }).click();
  await host.getByRole("button", { name: question }).click();
}

/** The words of the replies in a conversation, in order. */
async function replies(host: Locator): Promise<readonly string[]> {
  const all = await host
    .getByRole("log", { name: "Messages" })
    .locator(`li.chat-msg[data-kind="reply"] .chat-text`)
    .allTextContents();
  return all.map((text) => text.trim());
}

/** Starts a hotseat game: the Republic and the north are people at this device, the south is a computer. */
async function startHotseat(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { exact: true, name: "Local" }).click();
  await page.locator("#actor-north").selectOption("local-human");
  await startButton(page).click();
  await page.getByRole("button", { name: t("app.handoff.continue", { side: "Republican Government" }) }).click();
  await expect(page.locator(".map-vector")).toBeVisible();
}

/**
 * Hands the board what play cannot make: a hedge and a refusal in the south's conversation, and a
 * statement of the south that did not hold. Only the view is changed, never the host's own record.
 */
async function seedHedgeAndBroken(page: Page): Promise<void> {
  await page.evaluate(() => {
    type Message = {
      readonly author: string;
      readonly body: unknown;
      readonly id: string;
      readonly kind: string;
      readonly turn: number;
    };
    type Channel = { readonly id: string; readonly messages: readonly Message[]; readonly next: number };
    const store = (
      window as unknown as {
        __e2eStore: {
          dispatch: (action: unknown) => void;
          getState: () => {
            game: { view: { history: readonly unknown[]; state: { chat: { channels: readonly Channel[] } } } };
          };
        };
      }
    ).__e2eStore;
    const { view } = store.getState().game;
    const { chat } = view.state;
    const channels = chat.channels.map((channel) => {
      if (channel.id !== "pair:republic:south") return channel;
      const at = channel.next;
      const more: readonly Message[] = [
        { author: "republic", body: { intent: "fear" }, id: String(at), kind: "ask", turn: 1 },
        {
          author: "south",
          body: { band: "wary", claim: "hedge", intent: "fear", to: String(at), variant: 0 },
          id: String(at + 1),
          kind: "reply",
          turn: 1
        },
        { author: "republic", body: { intent: "want" }, id: String(at + 2), kind: "ask", turn: 1 },
        {
          author: "south",
          body: { band: "wary", claim: "refuse", intent: "want", to: String(at + 2), variant: 0 },
          id: String(at + 3),
          kind: "reply",
          turn: 1
        }
      ];
      return { ...channel, messages: [...channel.messages, ...more], next: at + 4 };
    });
    const broken = {
      audience: ["republic", "south"],
      channel: "pair",
      claim: "no-pact",
      intent: "attack",
      kind: "statement-broken",
      side: "republic",
      speaker: "south",
      stated: 1,
      to: "republic"
    };
    store.dispatch({
      payload: {
        ...view,
        history: [...view.history, { outcomes: [broken], turnNumber: 0 }],
        state: { ...view.state, chat: { ...chat, channels } }
      },
      type: "game/viewReceived"
    });
  });
}

test.describe("Talk on a phone", () => {
  test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

  test.beforeEach(async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size: "standard" }));
      },
      [displayKey] as const
    );
  });

  test("asks a computer, reads its answer, asks again and hears the same, then the table and a group", async ({
    page
  }) => {
    await startGame(page);
    const host = await openSouth(page);
    await expect(host.getByText(/^Cut off in the south/)).toBeVisible();
    await expect(host.getByText(/^They (do not )?trust you/)).toBeVisible();
    await expect(host.getByRole("note")).toHaveText(t("chatScreen.firstNote"));
    await ask(host, "Ask Southern Insurgent Command: Will you sign a pact with me?");
    await expect(host.locator(`li.chat-msg[data-kind="reply"]`)).toHaveCount(1);
    await expect(host.getByRole("note")).toHaveCount(0);
    const [first] = await replies(host);
    await ask(host, "Ask Southern Insurgent Command: Will you sign a pact with me?");
    await expect(host.locator(`li.chat-msg[data-kind="reply"]`)).toHaveCount(2);
    expect(await replies(host)).toEqual([first, first]);
    // Free text is written in the box and shows once the host has taken it.
    await host.getByLabel(t("chatScreen.composerLabel")).fill("A good day to you");
    await host.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(host.getByRole("log").getByText("A good day to you")).toBeVisible(); // wording-ok: fixture line or fragment of a sentence assembled from catalog lines
    // The table: ask a named computer.
    await host.getByRole("button", { name: "Back", exact: true }).click();
    await host.getByRole("button", { name: t("chatScreen.back") }).click();
    await expect(host.getByRole("region", { name: "Talk" })).toBeVisible();
    await host.getByRole("button", { name: /^Table/ }).click();
    await expect(host.getByRole("heading", { name: "The table" })).toBeVisible();
    await host.getByRole("button", { exact: true, name: "Ask" }).click();
    await host.getByRole("button", { name: /^Northern Insurgent Command/ }).click();
    await host
      .getByRole("button", {
        name: `${t("chatScreen.askTitle", { name: "Northern Insurgent Command" })}: ${t("chat.ask.attack")}`
      })
      .click();
    await expect(host.locator(`li.chat-msg[data-kind="reply"]`)).toHaveCount(1);
    // A group of the three sides.
    await host.getByRole("button", { name: t("chatScreen.back") }).click();
    await host.getByRole("button", { name: /^Groups/ }).click();
    await host.getByRole("button", { exact: true, name: "New group" }).click();
    await expect(host.getByRole("button", { name: t("chatScreen.startGroup") })).toBeDisabled();
    await host.getByRole("button", { name: /^Northern Insurgent Command/ }).click();
    await host.getByRole("button", { name: /^Southern Insurgent Command/ }).click();
    await host.getByRole("button", { name: t("chatScreen.startGroup") }).click();
    await expect(
      host.getByRole("heading", {
        name: t("chatScreen.groupTitle", { members: "Northern Insurgent Command, Southern Insurgent Command" })
      })
    ).toBeVisible();
  });

  test("a person's message can be muted, shown again and reported, through the hotseat path", async ({ page }) => {
    await startHotseat(page);
    let host = await openTalk(page);
    await host.getByRole("button", { name: /^Table/ }).click();
    await host.getByLabel(t("chatScreen.composerLabel")).fill("Greetings from the Republic");
    await host.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(host.getByRole("log").getByText("Greetings from the Republic")).toBeVisible(); // wording-ok: text written in the test, not catalog wording
    await sendOrders(page);
    await page.getByRole("button", { name: t("app.handoff.continue", { side: "Northern Insurgent Command" }) }).click();
    await expect(page.locator(".map-vector")).toBeVisible();
    host = await openTalk(page);
    await expect(host.getByRole("button", { name: /^Table/ })).toContainText("New");
    await host.getByRole("button", { name: /^Table/ }).click();
    await expect(host.getByText("Greetings from the Republic")).toBeVisible(); // wording-ok: text written in the test, not catalog wording
    await host
      .locator("li.chat-msg", { hasText: "Greetings from the Republic" })
      .getByRole("button", { name: t("chatScreen.moreLabel", { name: "Republican Government" }) })
      .click();
    await shot(page, "hotseat-menu");
    await host.getByRole("button", { name: t("chatScreen.report") }).click();
    await host.getByRole("button", { name: "Spam" }).click();
    await expect(host.getByText(t("chatScreen.reported"))).toBeVisible();
    await host
      .locator("li.chat-msg", { hasText: "Greetings from the Republic" })
      .getByRole("button", { name: t("chatScreen.moreLabel", { name: "Republican Government" }) })
      .click();
    await host.getByRole("button", { name: t("chatScreen.mute", { name: "Republican Government" }) }).click();
    await expect(host.getByText("Greetings from the Republic")).toHaveCount(0); // wording-ok: text written in the test, not catalog wording
    await expect(host.getByText(t("chatScreen.muted", { name: "Republican Government" }))).toBeVisible();
    await host.getByRole("button", { name: t("chatScreen.showMutedLabel", { name: "Republican Government" }) }).click();
    await expect(host.getByText("Greetings from the Republic")).toBeVisible(); // wording-ok: text written in the test, not catalog wording
  });
});

for (const setting of settings) {
  test.describe(`Talk at ${setting.label}`, () => {
    test.use({
      deviceScaleFactor: 2,
      hasTouch: setting.mobile,
      isMobile: setting.mobile,
      viewport: { height: setting.height, width: setting.width }
    });

    test(`shots at ${setting.label}`, async ({ browserName, page }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
        },
        [displayKey, setting.size] as const
      );
      const name = (what: string): string => `${setting.label}-${what}`;
      await startHotseat(page);
      let host = await openTalk(page);
      await shot(page, name("entries"));
      await host.getByRole("button", { name: /^Southern Insurgent Command\./ }).click();
      await shot(page, name("side-card"));
      await host
        .getByRole("button", { name: t("chatScreen.talkLabel", { name: "Southern Insurgent Command" }) })
        .click();
      await expect(host.getByRole("note")).toBeVisible();
      await shot(page, name("pair-first"));
      await host.getByRole("button", { exact: true, name: "Ask" }).click();
      await shot(page, name("question-list"));
      await host.getByRole("button", { name: t("chatScreen.aboutOther") }).click();
      await host.getByRole("button", { name: t("chatScreen.questionJoinOther") }).click();
      await shot(page, name("question-picker"));
      await host.getByRole("button", { name: /^Northern Insurgent Command/ }).click();
      await expect(host.locator(`li.chat-msg[data-kind="reply"]`)).toHaveCount(1);
      await ask(host, "Ask Southern Insurgent Command: Will you attack me?");
      await ask(host, "Ask Southern Insurgent Command: Will you sign a pact with me?");
      await expect(host.locator(`li.chat-msg[data-kind="reply"]`)).toHaveCount(2);
      await shot(page, name("pair-asked"));
      // Messages from the player fill the conversation to its limit: the box closes and says why.
      const box = host.getByLabel(t("chatScreen.composerLabel"));
      for (let n = 1; n <= 2; n += 1) {
        await box.fill(`Hello ${String(n)}`);
        await box.press("Enter");
        await expect(host.getByRole("log").getByText(`Hello ${String(n)}`)).toBeVisible();
      }
      await shot(page, name("pair-written"));
      await box.fill("Hello 3");
      await box.press("Enter");
      await expect(host.getByRole("status")).toContainText(t("chat.refusal.channelBusy"));
      await shot(page, name("pair-closed"));
      // A hedge, a refusal and a statement that did not hold, handed to the board (it cannot be played into being).
      await seedHedgeAndBroken(page);
      await page
        .locator(".chat-log")
        .getByText(/and then did\./)
        .scrollIntoViewIfNeeded();
      await shot(page, name("pair-hedge-broken"));
      // The table, with a question to a named computer.
      await host.getByRole("button", { name: "Back", exact: true }).click();
      await host.getByRole("button", { name: t("chatScreen.back") }).click();
      await host.getByRole("button", { name: /^Table/ }).click();
      await host.getByLabel(t("chatScreen.composerLabel")).fill("Good day to every side.");
      await host.getByLabel(t("chatScreen.composerLabel")).press("Enter");
      await host.getByRole("button", { exact: true, name: "Ask" }).click();
      await shot(page, name("table-question-list"));
      await host
        .getByRole("button", {
          name: `${t("chatScreen.askTitle", { name: "Southern Insurgent Command" })}: ${t("chat.ask.attack")}`
        })
        .click();
      await expect(host.locator(`li.chat-msg[data-kind="reply"]`)).toHaveCount(1);
      await shot(page, name("table"));
      // Groups: the list, the picker, a group of three.
      await host.getByRole("button", { name: t("chatScreen.back") }).click();
      await host.getByRole("button", { name: /^Groups/ }).click();
      await shot(page, name("groups-empty"));
      await host.getByRole("button", { exact: true, name: "New group" }).click();
      await host.getByRole("button", { name: /^Northern Insurgent Command/ }).click();
      await shot(page, name("new-group-one"));
      await host.getByRole("button", { name: /^Southern Insurgent Command/ }).click();
      await shot(page, name("new-group"));
      await host.getByRole("button", { name: t("chatScreen.startGroup") }).click();
      await expect(host.getByRole("heading", { name: /^Group with/ })).toBeVisible();
      await host.getByLabel(t("chatScreen.composerLabel")).fill("Three of us.");
      await host.getByLabel(t("chatScreen.composerLabel")).press("Enter");
      await expect(host.getByRole("log").getByText("Three of us.")).toBeVisible(); // wording-ok: text written in the test, not catalog wording
      await shot(page, name("group"));
      // The other person's turn: unread marks, then mute and report menus.
      await sendOrders(page);
      await page
        .getByRole("button", { name: t("app.handoff.continue", { side: "Northern Insurgent Command" }) })
        .click();
      await expect(page.locator(".map-vector")).toBeVisible();
      host = await openTalk(page);
      await shot(page, name("entries-unread"));
      await host.getByRole("button", { name: /^Table/ }).click();
      await expect(host.getByText("Good day to every side.")).toBeVisible(); // wording-ok: fixture line or fragment of a sentence assembled from catalog lines
      await host
        .locator("li.chat-msg", { hasText: "Good day to every side." })
        .getByRole("button", { name: t("chatScreen.moreLabel", { name: "Republican Government" }) })
        .click();
      await shot(page, name("menu"));
      await host.getByRole("button", { name: t("chatScreen.report") }).click();
      await shot(page, name("report-reasons"));
      await host.getByRole("button", { name: "Spam" }).click();
      await expect(host.getByText(t("chatScreen.reported"))).toBeVisible();
      await shot(page, name("reported"));
      await host
        .locator("li.chat-msg", { hasText: "Good day to every side." })
        .getByRole("button", { name: t("chatScreen.moreLabel", { name: "Republican Government" }) })
        .click();
      await host.getByRole("button", { name: t("chatScreen.mute", { name: "Republican Government" }) }).click();
      await expect(host.getByText(t("chatScreen.muted", { name: "Republican Government" }))).toBeVisible();
      await shot(page, name("muted"));
      // Every control is a tap size and nothing runs past the edge.
      const small = await page.evaluate(
        (min) =>
          Array.from(document.querySelectorAll(".card-body button, .card-body input"))
            .filter((el) => el.closest(".visually-hidden") === null)
            .map((el) => ({
              box: el.getBoundingClientRect(),
              name: (el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 30)
            }))
            .filter(({ box }) => box.height > 0 && (box.height < min || box.width < min - 8))
            .map(
              ({ box, name: label }) => `${label} ${String(Math.round(box.width))}x${String(Math.round(box.height))}`
            ),
        setting.mobile ? 44 : 40
      );
      expect(small).toEqual([]);
    });

    test(`the new group picker for Europe at ${setting.label}`, async ({ browserName, page }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
        },
        [displayKey, setting.size] as const
      );
      await startGame(page, "Europe, September 1805");
      const host = await openTalk(page);
      await shot(page, `${setting.label}-europe-entries`);
      await host.getByRole("button", { name: /^Groups/ }).click();
      await host.getByRole("button", { exact: true, name: "New group" }).click();
      await expect(host.getByRole("heading", { name: "New group" })).toBeVisible();
      await shot(page, `${setting.label}-europe-new-group`);
      await host
        .getByRole("button", { name: startsWith(t("chatScreen.neutralFold", { count: 0 }).replace(/0\)$/u, "")) })
        .click();
      await host.locator(".chat-pick-row").nth(2).click();
      await host.locator(".chat-pick-row").nth(3).click();
      await shot(page, `${setting.label}-europe-new-group-open`);
      await host.getByRole("button", { name: t("chatScreen.startGroup") }).click();
      await expect(host.getByRole("heading", { name: /^Group with/ })).toBeVisible();
    });
  });
}
