import type { Page } from "@playwright/test";

/** Gives the game a trade agreement between the Republic and the north, as if signed on turn 0. */
export async function seedTrade(page: Page): Promise<void> {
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
    const treaty = {
      author: "republic",
      clauses: [{ a: "republic", b: "north", type: "trade-agreement" }],
      endTurn: 9,
      id: "treaty-trade",
      parties: ["republic", "north"],
      signedTurn: 0
    };
    store.dispatch({
      payload: { ...view, state: { ...view.state, diplomacy: { ...diplomacy, treaties: [treaty] } } },
      type: "game/viewReceived"
    });
  });
}
