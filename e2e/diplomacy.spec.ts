import { mkdirSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { cardHost, chooseMove, endTurn, giveOrderTo, selectTerritory, startGame, topBar } from "./turn";
import { t } from "../src/main/i18n";
import { startsWith } from "./words";
import "../src/main/i18n/en/diplomacyScreen";
import "../src/main/i18n/en/aiDiplomacy";
import "../src/main/i18n/en/card";
import "../src/main/i18n/en/orders";

// The Diplomacy screen (diplomacy-ui) on shipped Spain 1936, which has a diplomacy block: build a
// treaty, send it, a computer signs and it stands; a refused one with "What would they say?" and a
// fix; the warning before an order that would break a promise. Shot at 390 Standard, 390 Large, 320
// and 1440 into build/shots/diplomacy-ui/ (not committed).

const displayKey = "spanish-diplomacy.display.v1";
const out = "build/shots/diplomacy-ui";

const settings = [
  { height: 844, label: "390-standard", mobile: true, size: "standard", width: 390 },
  { height: 844, label: "390-large", mobile: true, size: "large", width: 390 },
  { height: 640, label: "320", mobile: true, size: "standard", width: 320 },
  { height: 900, label: "1440", mobile: false, size: "standard", width: 1440 }
] as const;

/** The drop-down's answer at the top of the card, so a shot shows what a player would read. */
async function shotAnswer(page: Page, name: string): Promise<void> {
  await page.locator(".dip-opinions").evaluate((element) => {
    element.scrollIntoView({ block: "start" });
  });
  await shot(page, name);
}

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(out, { recursive: true });
  await page.screenshot({ path: `${out}/${name}.png` });
}

async function openDiplomacy(page: Page): Promise<Locator> {
  await topBar(page).getByRole("button", { name: /World/ }).click();
  const host = cardHost(page);
  await host.getByRole("tab", { exact: true, name: "Diplomacy" }).click();
  await expect(host.getByRole("heading", { exact: true, name: t("diplomacyScreen.sidesHeading") })).toBeVisible();
  return host;
}

async function openNorth(page: Page): Promise<Locator> {
  const host = await openDiplomacy(page);
  await host.getByRole("button", { name: /^Northern Insurgent Command\./ }).click();
  await expect(host.getByRole("heading", { name: "Northern Insurgent Command" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
  return host;
}

/** From the Diplomacy tab's side card, adds one clause by its menu words to a section ("ask" or "offer"). */
async function add(host: Locator, section: "ask" | "offer", clause: string): Promise<void> {
  await host
    .getByRole("button", { exact: true, name: section === "ask" ? "Add to what you ask" : "Add to what you offer" })
    .click();
  await host.getByRole("button", { exact: true, name: clause }).click();
}

test.describe("Diplomacy on a phone", () => {
  test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

  test.beforeEach(async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size: "standard" }));
      },
      [displayKey] as const
    );
    await startGame(page);
  });

  test("builds a treaty, sends it, signs it, and the report names it and opens the side", async ({ page }) => {
    const host = await openNorth(page);
    await shot(page, "side-card");
    await host.getByRole("button", { name: t("diplomacyScreen.propose") }).tap();
    await expect(host.getByRole("heading", { name: t("diplomacyScreen.propose") })).toBeFocused();
    await shot(page, "builder-empty");
    await add(host, "offer", t("diplomacyScreen.choice.tradeAgreement"));
    await expect(host.getByRole("heading", { name: t("diplomacyScreen.summaryHeading") }).locator("..")).toContainText(
      "trade with each other" // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    );
    // What the computer would say is the host's to tell; a change it suggests is taken when it would refuse.
    await host.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }).tap();
    await expect(host.locator(".dip-opinion")).toBeVisible();
    const fix = host.getByRole("button", { name: /^Add this: / }).first();
    if ((await fix.count()) > 0) await fix.tap();
    await shot(page, "builder-filled");
    await host.getByRole("button", { name: t("diplomacyScreen.send") }).tap();
    await expect(host.getByRole("status")).toContainText(t("diplomacyScreen.sent"));
    await expect(host.getByRole("button", { name: /^A treaty with Northern Insurgent Command/ })).toContainText(
      "Not marked"
    );
    await shot(page, "waiting");
    await host.getByRole("button", { name: /^A treaty with Northern Insurgent Command/ }).tap();
    await host.getByRole("button", { exact: true, name: "Sign" }).tap();
    await expect(host.getByRole("button", { exact: true, name: "Sign" })).toHaveAttribute("aria-pressed", "true");
    await endTurn(page);
    // The report names the treaty, and a tap on it opens the side's card.
    const report = cardHost(page);
    const group = report.locator("details.outcome-group", { hasText: /Treaties \(\d+\)/ });
    if ((await group.getAttribute("open")) === null) await group.locator("summary").click();
    await shot(page, "report-treaties");
    await group
      .getByRole("button", { name: /Show in Diplomacy/ })
      .first()
      .tap();
    await expect(cardHost(page).getByRole("tab", { name: "Diplomacy", selected: true })).toBeVisible();
    await shot(page, "report-opens-side");
  });

  test("a refused treaty: asks why, takes the fix, and it passes", async ({ page }) => {
    const host = await openNorth(page);
    await host.getByRole("button", { name: t("diplomacyScreen.propose") }).tap();
    await add(host, "ask", t("diplomacyScreen.choice.transfer"));
    const fold = host.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.tap();
    await expect(
      host.getByText(t("diplomacyScreen.wouldRefuse", { name: "Northern Insurgent Command" }))
    ).toBeVisible();
    await expect(host.locator(".dip-opinion .dip-list li").first()).toBeVisible();
    await shotAnswer(page, "advice-refuse");
    await host
      .getByRole("button", { name: /^Add this: / })
      .first()
      .tap();
    await expect(host.getByText(t("diplomacyScreen.willSign", { name: "Northern Insurgent Command" }))).toBeVisible();
    await shotAnswer(page, "advice-fixed");
    // Nothing a score would show.
    expect(await host.locator(".dip-opinions").innerText()).not.toMatch(/\bscore\b|\bpoints?\b/i);
  });

  test("warns before an order that breaks a promise, and Cancel leaves it out", async ({ page }) => {
    await seedPact(page);
    await selectTerritory(page, "madrid");
    await chooseMove(page);
    await cardHost(page)
      .locator(".pick-list")
      .getByRole("button", { name: /^Castilla y León\b/ })
      .first()
      .click();
    const warning = page.getByRole("alertdialog", { name: t("diplomacyScreen.breachTitle") });
    await expect(warning).toBeVisible();
    await expect(warning).toContainText(
      "This would break your promise to Northern Insurgent Command" // wording-ok: fixture line or fragment of a sentence assembled from catalog lines
    );
    await shot(page, "breach-move");
    await warning.getByRole("button", { name: "Cancel" }).tap();
    await expect(warning).toHaveCount(0);
  });
});

test.describe("A demand with a threat on a phone", () => {
  test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

  test("attaches an order, sends the demand, and the report says what became of it", async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "Measured in Chromium only.");
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size: "standard" }));
      },
      [displayKey] as const
    );
    await startGame(page);
    await selectTerritory(page, "madrid");
    await chooseMove(page);
    await giveOrderTo(page, "Castilla-La Mancha");
    const host = await openNorth(page);
    await host.getByRole("button", { name: t("diplomacyScreen.demand") }).tap();
    await add(host, "ask", t("diplomacyScreen.choice.transfer"));
    await host.getByRole("checkbox").first().check();
    await shot(page, "demand");
    await host.getByRole("button", { name: t("diplomacyScreen.demandSend") }).tap();
    await expect(host.getByRole("status")).toContainText("Sent.");
    await shot(page, "demand-waiting");
    await endTurn(page);
    await cardHost(page)
      .locator("details.outcome-group", { hasText: /Treaties/ })
      .scrollIntoViewIfNeeded();
    await expect(cardHost(page)).toContainText("ultimatum");
    await shot(page, "report-demand");
  });
});

for (const setting of settings) {
  test.describe(`Diplomacy at ${setting.label}`, () => {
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
      await startGame(page);
      const host = await openDiplomacy(page);
      await shot(page, `${setting.label}-list`);
      await host.getByRole("button", { name: /^Northern Insurgent Command\./ }).click();
      await shot(page, `${setting.label}-side`);
      await host.getByRole("button", { name: t("diplomacyScreen.propose") }).click();
      await add(host, "ask", t("diplomacyScreen.choice.transfer"));
      await add(host, "offer", t("diplomacyScreen.choice.tradeAgreement"));
      await host.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }).click();
      await shot(page, `${setting.label}-builder-open`);
      // Nothing is cut off, and every control is a tap size.
      const small = await page.evaluate(
        (min) =>
          Array.from(document.querySelectorAll(".card-body button, .card-body select, .card-body input[type=checkbox]"))
            .filter((el) => el.closest(".visually-hidden") === null)
            .map((el) => ({
              box: (el.closest("label") ?? el).getBoundingClientRect(),
              name: (el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 30)
            }))
            .filter(({ box }) => box.height > 0 && (box.height < min || box.width < min - 8))
            .map(({ box, name }) => `${name} ${String(Math.round(box.width))}x${String(Math.round(box.height))}`),
        setting.mobile ? 44 : 40
      );
      expect(small).toEqual([]);
    });
  });
}

/** Hands the game a pact of peace between the Republic and the north, as if signed on turn 0 (computers will not make one by play). */
async function seedPact(page: Page, type: "coalition" | "non-aggression" = "non-aggression"): Promise<void> {
  await page.evaluate((pactType) => {
    const store = (
      window as unknown as {
        __e2eStore: {
          dispatch: (action: unknown) => void;
          getState: () => { game: { view: { state: { diplomacy?: Record<string, unknown> } } } };
        };
      }
    ).__e2eStore;
    const { view } = store.getState().game;
    const diplomacy = view.state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
    const pact = {
      endTurn: 9,
      id: "pact-1",
      members: ["republic", "north"],
      signedTurn: 0,
      treatyId: "treaty-1",
      type: pactType
    };
    store.dispatch({
      payload: { ...view, state: { ...view.state, diplomacy: { ...diplomacy, pacts: [pact] } } },
      type: "game/viewReceived"
    });
  }, type);
}

/** Hands the game a war between the Republic and the north. */
async function seedWar(page: Page): Promise<void> {
  await page.evaluate(() => {
    const store = (
      window as unknown as {
        __e2eStore: {
          dispatch: (action: unknown) => void;
          getState: () => { game: { view: { state: { diplomacy?: Record<string, unknown> } } } };
        };
      }
    ).__e2eStore;
    const { view } = store.getState().game;
    const diplomacy = view.state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
    store.dispatch({
      payload: { ...view, state: { ...view.state, diplomacy: { ...diplomacy, wars: [["north", "republic"]] } } },
      type: "game/viewReceived"
    });
  });
}

for (const setting of settings) {
  test.describe(`A war at ${setting.label}`, () => {
    test.use({
      deviceScaleFactor: 2,
      hasTouch: setting.mobile,
      isMobile: setting.mobile,
      viewport: { height: setting.height, width: setting.width }
    });

    test(`the list puts the side at war first at ${setting.label}`, async ({ browserName, page }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
        },
        [displayKey, setting.size] as const
      );
      await startGame(page);
      await seedWar(page);
      const host = await openDiplomacy(page);
      await expect(host.getByRole("heading", { name: /^At war \(1\)$/ })).toBeVisible();
      await expect(host.getByRole("button", { name: /^Northern Insurgent Command\. At war\./ })).toBeVisible();
      await shot(page, `${setting.label}-list-war`);
    });
  });
}

for (const setting of settings) {
  test.describe(`Warnings, notice and demand at ${setting.label}`, () => {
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
      await startGame(page);
      await seedPact(page);
      const name = (what: string): string => `${setting.label}-${what}`;
      // A pact shows on the row, and the card offers a notice with its cost.
      const host = await openDiplomacy(page);
      await shot(page, name("list-pact"));
      await host.getByRole("button", { name: /^Northern Insurgent Command\./ }).click();
      await host.getByRole("button", { name: t("diplomacyScreen.noticeButton") }).scrollIntoViewIfNeeded();
      await shot(page, name("notice"));
      await host.getByRole("button", { name: t("diplomacyScreen.leaveNow") }).click();
      await expect(host.getByRole("alertdialog", { name: t("diplomacyScreen.breachTitle") })).toBeVisible();
      await host.getByRole("alertdialog").scrollIntoViewIfNeeded();
      await shot(page, name("breach-leave"));
      await host.getByRole("button", { name: "Cancel" }).click();
      await cardHost(page).getByRole("button", { exact: true, name: "Close" }).click();
      // An attack on the north holds the order and warns.
      await selectTerritory(page, "madrid");
      await chooseMove(page);
      await cardHost(page)
        .locator(".pick-list")
        .getByRole("button", { name: /^Castilla y León\b/ })
        .first()
        .click();
      const warning = page.getByRole("alertdialog", { name: t("diplomacyScreen.breachTitle") });
      await expect(warning).toBeVisible();
      await expect(warning).toContainText("peace: attacking");
      await shot(page, name("breach-attack"));
      await warning.getByRole("button", { name: "Cancel" }).click();
      // A raid on a district of the north warns too.
      await cardHost(page)
        .getByRole("button", { exact: true, name: "Close" })
        .click()
        .catch(() => undefined);
      await selectTerritory(page, "madrid");
      await cardHost(page)
        .getByRole("checkbox", { name: /^Breguet XIX Light Bombers/ })
        .check();
      await cardHost(page)
        .getByRole("list", { exact: true, name: "Orders" })
        .getByRole("button", { name: /^Raid/ })
        .click();
      await selectTerritory(page, "castilla-y-leon");
      await cardHost(page)
        .getByRole("button", { name: /^Burgos/ })
        .click();
      await expect(warning).toBeVisible();
      await expect(warning).toContainText("peace: raiding");
      await shot(page, name("breach-raid"));
      await warning.getByRole("button", { name: t("diplomacyScreen.breachGive") }).click();
      await expect(warning).toHaveCount(0);
      // The demand with a threat, with the raid left as the order to attach.
      await topBar(page).getByRole("button", { name: /World/ }).click();
      const world = cardHost(page);
      await world.getByRole("tab", { exact: true, name: "Diplomacy" }).click();
      await world.getByRole("button", { name: t("diplomacyScreen.demand") }).click();
      await world.getByRole("button", { name: t("diplomacyScreen.addToAsk") }).click();
      await world.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }).click();
      await shot(page, name("demand"));
    });
  });
}

test.describe("Europe 1805, twenty-one other sides", () => {
  for (const setting of settings) {
    test.describe(`at ${setting.label}`, () => {
      test.use({
        deviceScaleFactor: 2,
        hasTouch: setting.mobile,
        isMobile: setting.mobile,
        viewport: { height: setting.height, width: setting.width }
      });

      test(`reads at a glance and the picker holds eight sides at ${setting.label}`, async ({ browserName, page }) => {
        test.skip(browserName !== "chromium", "Measured in Chromium only.");
        await page.addInitScript(
          ([key, size]) => {
            window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
          },
          [displayKey, setting.size] as const
        );
        await startGame(page, "Europe, September 1805");
        const host = await openDiplomacy(page);
        await shot(page, `europe-${setting.label}-list`);
        const fold = host.getByRole("button", {
          name: new RegExp(
            `^${t("diplomacyScreen.otherSides", { count: "\\d+" })}$`.replace("(", "\\(").replace(")", "\\)"),
            "u"
          )
        });
        if ((await fold.count()) > 0) {
          await fold.click();
          await shot(page, `europe-${setting.label}-list-open`);
        }
        await host
          .getByRole("button", { name: /Trusts you/ })
          .first()
          .click();
        await host.getByRole("button", { name: t("diplomacyScreen.propose") }).click();
        const picker = host.getByLabel(startsWith(t("diplomacyScreen.whoLimit", { max: 8 }).replace(/,.*$/u, "")));
        for (let count = 0; count < 6; count += 1) {
          const many = host.getByRole("button", {
            name: new RegExp(`^\\d+ ${t("diplomacyScreen.withCount", { count: 0 }).replace(/^0 /u, "")}`, "u")
          });
          if (count >= 2) {
            await expect(many).toBeVisible();
            if ((await many.getAttribute("aria-expanded")) === "false") await many.click();
          }
          const value = await picker.locator("option:not([value=''])").first().getAttribute("value");
          if (value === null) break;
          await picker.selectOption(value);
        }
        await shot(page, `europe-${setting.label}-builder-open`);
        await expect(host.locator(".dip-chips").first().getByRole("button")).toHaveCount(7);
        await host.getByRole("button", { name: startsWith(t("diplomacyScreen.withCount", { count: 7 })) }).click();
        await shot(page, `europe-${setting.label}-builder`);
        const overflow = await page.evaluate(() => {
          const body = document.querySelector(".card-body");
          return body === null ? 0 : body.scrollWidth - body.clientWidth;
        });
        expect(overflow).toBeLessThanOrEqual(1);
      });
    });
  }
});

/** Answers "what would they say?" as given, in place of the host (a shot of a verdict play does not reach easily). */
async function answerAs(page: Page, advice: unknown): Promise<void> {
  await page.evaluate((given) => {
    (window as unknown as { __e2eAdvise: (ask: () => unknown) => void }).__e2eAdvise(() => given);
  }, advice);
}

for (const setting of settings) {
  test.describe(`What would they say at ${setting.label}`, () => {
    test.use({
      deviceScaleFactor: 2,
      hasTouch: setting.mobile,
      isMobile: setting.mobile,
      viewport: { height: setting.height, width: setting.width }
    });

    test(`each verdict, a private reason and a refusal at ${setting.label}`, async ({ browserName, page }) => {
      test.skip(browserName !== "chromium", "Measured in Chromium only.");
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ reviewOrders: true, size }));
        },
        [displayKey, setting.size] as const
      );
      await startGame(page);
      const host = await openNorth(page);
      await host.getByRole("button", { name: t("diplomacyScreen.propose") }).click();
      await add(host, "ask", t("diplomacyScreen.choice.transfer"));
      await host.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }).click();
      await expect(
        host.getByText(t("diplomacyScreen.wouldRefuse", { name: "Northern Insurgent Command" }))
      ).toBeVisible();
      await shotAnswer(page, `${setting.label}-advice-refuse`);
      const say = async (verdict: string, reasons: readonly unknown[]): Promise<void> => {
        await answerAs(page, { advice: [{ faction: "north", reasons, suggestions: [], verdict }], ok: true });
        // A new draft makes the host be asked again.
        await host.getByRole("button", { name: "More" }).click();
      };
      await say("close", [{ amount: -1, code: "margin" }]);
      await expect(
        host.getByText(t("diplomacyScreen.mightSign", { name: "Northern Insurgent Command" }))
      ).toBeVisible();
      await shotAnswer(page, `${setting.label}-advice-close`);
      await say("refuse", [{ amount: -1, code: "private" }]);
      await expect(host.getByText(t("aiDiplomacy.private"))).toBeVisible();
      await shotAnswer(page, `${setting.label}-advice-private`);
      await say("sign", []);
      await expect(host.getByText(t("diplomacyScreen.willSign", { name: "Northern Insurgent Command" }))).toBeVisible();
      await shotAnswer(page, `${setting.label}-advice-sign`);
      await answerAs(page, { ok: false, refusal: { code: "turn-ended" } });
      await host.getByRole("button", { name: "More" }).click();
      await expect(host.getByRole("alert")).toContainText(
        t("card.roll.trait", { general: "Your turn", trait: "over." })
      );
      await shotAnswer(page, `${setting.label}-advice-refused`);
    });
  });
}
