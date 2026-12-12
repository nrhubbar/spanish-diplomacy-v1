// @vitest-environment jsdom
// diplomacy-ui: the stand-in scorer's branches, what the host refuses said in place, demands seen from the target, and a notice already given.
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf, withDiplomacy } from "../../../main/engine/diplomacy/state";
import type { Clause, GameState, ResourceId } from "../../../main/engine/types";
import { openDraft, openSide } from "../../../main/screens/diplomacy/nav";
import { commandRefused, sendTreatyCommand } from "../../../main/state/gameActions";
import {
  inStore,
  Live,
  north,
  planningStore,
  republic,
  resetScreen,
  south,
  spainFull,
  started,
  toScreen
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";
import "../../../main/i18n/en/card";
import "../../../main/i18n/en/diplomacy";

afterEach(() => {
  cleanup();
  resetScreen();
});

const funds = "funds" as ResourceId;
const pay = (from: typeof republic, to: typeof republic, amount: number): Clause => ({
  amount,
  from,
  resourceId: funds,
  to,
  type: "transfer"
});
const board = started();

describe("what the host refused, in place", () => {
  const draftOf = (state: GameState) => state;
  const send = async () => {
    const state = draftOf(started());
    const store = planningStore(state);
    inStore(store, <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`^(${t("diplomacyScreen.noticeButton")}|${t("diplomacyScreen.propose")})`, "u")
      })
    );
    return { store, user };
  };

  it("words a treaty refusal, an ended turn and any other no", async () => {
    const { store } = await send();
    act(() => {
      // A treaty command went to the host (a draft that is gone); what it refused is said from then on.
      store.dispatch(sendTreatyCommand({ draftId: "gone", kind: "abandon-treaty" }));
      store.dispatch(commandRefused({ refusal: { code: "bad-treaty", refusal: { code: "draft-changed" } } as never }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(t("diplomacy.refuseChanged"));
    act(() => {
      store.dispatch(commandRefused({ refusal: { code: "turn-ended" } }));
    });
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        t("card.roll.trait", { general: "Your turn", trait: "over." })
      );
    });
    act(() => {
      store.dispatch(commandRefused({ refusal: { code: "unknown-action", online: true } }));
    });
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(t("diplomacyScreen.otherRefusal"));
    });
  });
});

describe("a notice already given, and a demand seen from its target", () => {
  it("says so, and takes it back", async () => {
    const base = diplomacyOf(board);
    const state = withDiplomacy(board, {
      ...base,
      intents: [{ by: republic, how: "notice", id: "t1" }],
      treaties: [
        {
          author: republic,
          clauses: [{ a: republic, b: north, type: "trade-agreement" }],
          endTurn: 9,
          id: "t1",
          parties: [republic, north],
          signedTurn: 1
        }
      ]
    });
    const store = planningStore(state);
    inStore(store, <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    expect(screen.getByRole("status")).toHaveTextContent(/You gave notice\. It ends on turn \d+\./u);
    await userEvent.setup().click(screen.getByRole("button", { name: t("diplomacyScreen.takeBack") }));
    await waitFor(() => {
      expect(store.getState().game.view?.state.diplomacy?.intents ?? []).toEqual([]);
    });
  });

  it("shows the threatened place to the target, who may sign or refuse", () => {
    const made = createDraft(spainFull, board, north, {
      clauses: [pay(republic, north, 3)],
      lifetime: 2,
      parties: [north, republic],
      ultimatum: { orders: [], threat: "madrid" as never }
    });
    if (!made.ok) throw new Error(JSON.stringify(made.refusal));
    const store = planningStore(made.state);
    inStore(store, <Live />);
    act(() => {
      toScreen(openDraft(made.draftId));
    });
    expect(screen.getByRole("heading", { name: /A demand with a threat from/u })).toBeInTheDocument();
    expect(screen.getByText(t("diplomacyScreen.threatens", { place: "Madrid" }))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("diplomacyScreen.sign") })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("diplomacyScreen.changeTerms") })).toBeNull();
  });

  it("shows an empty card where the draft is gone", () => {
    inStore(planningStore(board), <Live />);
    act(() => {
      toScreen(openDraft("gone"));
    });
    expect(screen.getByText(t("diplomacyScreen.noWaiting"))).toBeInTheDocument();
    expect(south).toBe("south");
  });
});
