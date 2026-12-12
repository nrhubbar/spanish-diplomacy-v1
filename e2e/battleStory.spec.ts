import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { cardHost, startGame } from "./turn";
import { t } from "../src/main/i18n";
import "../src/main/i18n/en/common";
import "../src/main/i18n/en/diplomacyScreen";
import "../src/main/i18n/en/crisis";
import "../src/main/i18n/en/card";
import "../src/main/i18n/en/battleStory";

// Battles with several sides: the crisis banner on the planning screen,
// at a phone's width. The crisis is handed to the game as the engine would have recorded it.
// The story card itself is covered by unit tests built from real engine turns (src/test/ui/battleStoryCard.test.tsx).

const out = "build/e2e/battle-story";

const displayKey = "spanish-diplomacy.display.v1";
const settings = [
  { height: 844, label: "390-standard", size: "standard", width: 390 },
  { height: 844, label: "390-large", size: "large", width: 390 },
  { height: 640, label: "320-standard", size: "standard", width: 320 }
] as const;

test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

test("a crisis the player is in shows a banner that opens the place and the treaty builder", async ({ page }) => {
  mkdirSync(out, { recursive: true });
  await startGame(page);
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
    const crisis = { deadlineTurn: 2, holder: "north", other: "republic", territoryId: "la-rioja", turn: 1 };
    store.dispatch({
      payload: { ...view, state: { ...view.state, diplomacy: { ...diplomacy, crises: [crisis] } } },
      type: "game/viewReceived"
    });
  });
  const banner = page.getByRole("region", { name: "Crises" });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(t("crisis.title", { place: "La Rioja" }));
  await expect(banner).toContainText("Settle it by the end of Turn 2"); // wording-ok: fragment or sentence assembled from catalog lines and scenario names
  await page.screenshot({ path: `${out}/crisis-banner-folded-390.png` });
  await banner.getByText(t("crisis.title", { place: "La Rioja" })).click();
  await expect(banner).toContainText(t("crisis.drawOther", { holder: "Northern Insurgent Command" }));
  await page.screenshot({ path: `${out}/crisis-banner-390.png` });
  await banner.getByRole("button", { name: t("crisis.openPlace", { place: "La Rioja" }) }).click();
  await expect(cardHost(page)).toContainText("La Rioja");
  await banner.getByRole("button", { name: /^Ask Northern Insurgent Command for Military Access/ }).click();
  await expect(cardHost(page).getByRole("heading", { name: t("diplomacyScreen.propose") })).toBeVisible();
  await expect(cardHost(page)).toContainText("Military Access");
  await page.screenshot({ path: `${out}/crisis-builder-390.png` });
});

for (const setting of settings) {
  test.describe(`the story card at ${setting.label}`, () => {
    test.use({ viewport: { height: setting.height, width: setting.width } });
    test(`tells a battle with several sides as one story, and its note stays on screen at ${setting.label}`, async ({
      page
    }) => {
      mkdirSync(out, { recursive: true });
      await page.addInitScript(
        ([key, size]) => {
          window.localStorage.setItem(key, JSON.stringify({ size }));
        },
        [displayKey, setting.size] as const
      );
      await startGame(page);
      // A report is handed to the game with the story and crisis the engine would have told for a combined attack on La Rioja.
      await page.evaluate(() => {
        type Unit = { id: string; factionId: string };
        const store = (
          window as unknown as {
            __e2eStore: {
              dispatch: (action: unknown) => void;
              getState: () => {
                game: {
                  view: {
                    state: { diplomacy?: Record<string, unknown>; units: Record<string, Unit> };
                    version: number;
                  };
                };
              };
            };
          }
        ).__e2eStore;
        const { view } = store.getState().game;
        const of = (side: string): string[] =>
          Object.values(view.state.units)
            .filter((unit) => unit.factionId === side)
            .slice(0, 2)
            .map((unit) => unit.id);
        const crisis = { deadlineTurn: 2, holder: "south", other: "republic", territoryId: "la-rioja", turn: 1 };
        const group = (ids: string[], attack: number) => ({
          attack,
          attackLeft: attack,
          defence: 6,
          factionIds: ids,
          won: true
        });
        const story = {
          armies: [
            ...of("north").map((unitId) => ({ ending: { kind: "destroyed" }, factionId: "north", unitId })),
            ...of("south").map((unitId) => ({ ending: { kind: "held" }, factionId: "south", unitId })),
            ...of("republic").map((unitId) => ({ ending: { kind: "guest" }, factionId: "republic", unitId }))
          ],
          contested: true,
          crisis,
          defence: 6,
          groups: [group(["south", "republic"], 20), group(["north"], 6)],
          holder: { factionId: "south", reason: "only-winner" },
          kind: "battle-story",
          sides: [
            {
              armiesLost: 2,
              combinedWith: [],
              demoralized: 0,
              factionId: "north",
              group: 1,
              menLost: 200,
              role: "attacker",
              split: true,
              value: 6
            },
            {
              armiesLost: 0,
              combinedWith: ["republic"],
              demoralized: 0,
              factionId: "south",
              group: 0,
              menLost: 0,
              role: "attacker",
              split: false,
              value: 12
            },
            {
              armiesLost: 0,
              combinedWith: ["south"],
              demoralized: 0,
              factionId: "republic",
              group: 0,
              menLost: 0,
              role: "attacker",
              split: true,
              value: 8
            }
          ],
          site: "assault",
          split: true,
          territoryId: "la-rioja"
        };
        const diplomacy = view.state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
        const finalState = { ...view.state, diplomacy: { ...diplomacy, crises: [crisis] } };
        const report = {
          cityChanges: [],
          controlChanges: [],
          finalState,
          progress: [],
          subTerritoryChanges: [],
          submittedOrders: [],
          outcomes: [story, { crisis, kind: "crisis-started" }],
          turnNumber: 1
        };
        store.dispatch({
          payload: { ...view, report, state: finalState, status: "active", version: view.version + 1 },
          type: "game/viewReceived"
        });
      });
      const report = cardHost(page);
      await expect(report.locator("details.battle-card")).toBeVisible();
      await report.locator("details.battle-card > summary").click();
      await expect(report.locator(".battle-story-side")).toHaveCount(3);
      await expect(page.getByRole("region", { name: "Crises" })).toBeVisible();
      await page.screenshot({ path: `${out}/story-card-${setting.label}.png` });
      await report.getByRole("button", { name: t("common.iconTip", { name: t("battleStory.infoName") }) }).click();
      const note = page.getByRole("tooltip");
      await expect(note).toBeVisible();
      // The whole note is on screen, whatever the card's own scrolling.
      const box = (await note.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(setting.width);
      expect(box.y + box.height).toBeLessThanOrEqual(setting.height);
      await page.screenshot({ path: `${out}/story-info-${setting.label}.png` });
      await page.keyboard.press("Escape");
      const rule = report.locator(".battle-story-rule");
      await rule.locator("summary").click();
      await expect(rule.locator("li")).toHaveCount(5);
      await rule.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${out}/story-rule-${setting.label}.png` });
    });
  });
}
