import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { cardHost, startGame } from "./turn";

// Battles with several sides (M5 R1 attempt 2, item 8): the crisis banner on the planning screen,
// at a phone's width. The crisis is handed to the game as the engine would have recorded it.
// The story card itself is covered by unit tests built from real engine turns (src/test/ui/battleStoryCard.test.tsx).

const out = "build/e2e/battle-story";

test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });

test("a crisis the player is in shows a banner that opens the place and the treaty builder", async ({ page }) => {
  mkdirSync(out, { recursive: true });
  await startGame(page);
  await page.evaluate(() => {
    const store = (window as unknown as { __e2eStore: { dispatch: (action: unknown) => void; getState: () => { game: { view: { state: { diplomacy?: Record<string, unknown> } } } } } }).__e2eStore;
    const { view } = store.getState().game;
    const diplomacy = view.state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
    const crisis = { deadlineTurn: 2, holder: "north", other: "republic", territoryId: "la-rioja", turn: 1 };
    store.dispatch({ payload: { ...view, state: { ...view.state, diplomacy: { ...diplomacy, crises: [crisis] } } }, type: "game/viewReceived" });
  });
  const banner = page.getByRole("region", { name: "Crises" });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Crisis in La Rioja");
  await expect(banner).toContainText("Settle it by the end of Turn 2");
  await page.screenshot({ path: `${out}/crisis-banner-folded-390.png` });
  await banner.getByText("Crisis in La Rioja").click();
  await expect(banner).toContainText("Ask Northern Insurgent Command for Military Access");
  await page.screenshot({ path: `${out}/crisis-banner-390.png` });
  await banner.getByRole("button", { name: "Open La Rioja" }).click();
  await expect(cardHost(page)).toContainText("La Rioja");
  await banner.getByRole("button", { name: /^Ask Northern Insurgent Command for Military Access/ }).click();
  await expect(cardHost(page).getByRole("heading", { name: "Propose a treaty" })).toBeVisible();
  await expect(cardHost(page)).toContainText("Military Access");
  await page.screenshot({ path: `${out}/crisis-builder-390.png` });
});

test("the turn report tells a battle with several sides as one story, with the crisis banner above the map", async ({ page }) => {
  mkdirSync(out, { recursive: true });
  await startGame(page);
  // A report is handed to the game with the story and crisis the engine would have told for a combined attack on La Rioja.
  await page.evaluate(() => {
    type Unit = { id: string; factionId: string };
    const store = (window as unknown as { __e2eStore: { dispatch: (action: unknown) => void; getState: () => { game: { view: { state: { diplomacy?: Record<string, unknown>; units: Record<string, Unit> }; version: number } } } } }).__e2eStore;
    const { view } = store.getState().game;
    const of = (side: string): string[] => Object.values(view.state.units).filter((unit) => unit.factionId === side).slice(0, 2).map((unit) => unit.id);
    const crisis = { deadlineTurn: 2, holder: "south", other: "republic", territoryId: "la-rioja", turn: 1 };
    const group = (ids: string[], attack: number) => ({ attack, attackLeft: attack, defence: 6, factionIds: ids, won: true });
    const story = {
      armies: [...of("north").map((unitId) => ({ ending: { kind: "destroyed" }, factionId: "north", unitId })), ...of("south").map((unitId) => ({ ending: { kind: "held" }, factionId: "south", unitId })), ...of("republic").map((unitId) => ({ ending: { kind: "contested" }, factionId: "republic", unitId }))],
      contested: true,
      crisis,
      defence: 6,
      groups: [group(["south", "republic"], 20)],
      holder: { factionId: "south", reason: "only-winner" },
      kind: "battle-story",
      sides: [
        { armiesLost: 2, combinedWith: [], demoralized: 0, factionId: "north", menLost: 200, role: "defender", split: false, value: 6 },
        { armiesLost: 0, combinedWith: ["republic"], demoralized: 0, factionId: "south", group: 0, menLost: 0, role: "attacker", split: false, value: 12 },
        { armiesLost: 0, combinedWith: ["south"], demoralized: 0, factionId: "republic", group: 0, menLost: 0, role: "attacker", split: false, value: 8 }
      ],
      site: "entry",
      split: false,
      territoryId: "la-rioja"
    };
    const diplomacy = view.state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
    const finalState = { ...view.state, diplomacy: { ...diplomacy, crises: [crisis] } };
    const report = { cityChanges: [], controlChanges: [], finalState, progress: [], subTerritoryChanges: [], submittedOrders: [], outcomes: [story, { crisis, kind: "crisis-started" }], turnNumber: 1 };
    store.dispatch({ payload: { ...view, report, state: finalState, status: "active", version: view.version + 1 }, type: "game/viewReceived" });
  });
  const report = cardHost(page);
  await expect(report.locator("details.battle-card")).toBeVisible();
  await report.locator("details.battle-card > summary").click();
  await expect(report.locator(".battle-story-side")).toHaveCount(3);
  await expect(page.getByRole("region", { name: "Crises" })).toBeVisible();
  await page.screenshot({ path: `${out}/story-card-390.png` });
  await report.getByRole("button", { name: "How it was decided: what this means" }).click();
  await expect(report.getByRole("tooltip")).toBeVisible();
  await page.screenshot({ path: `${out}/story-info-390.png` });
});
