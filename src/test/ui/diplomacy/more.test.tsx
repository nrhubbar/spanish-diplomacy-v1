// diplomacy-ui: the stand-in scorer's branches, what the host refuses said in place, demands seen from the target, and a notice already given.
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf, withDiplomacy } from "../../../main/engine/diplomacy/state";
import type { Clause, GameState, ResourceId } from "../../../main/engine/types";
import { openDraft, openSide } from "../../../main/screens/diplomacy/nav";
import { commandRefused } from "../../../main/state/gameActions";
import { inStore, Live, north, planningStore, republic, resetScreen, south, spainFull, started } from "./harness";

afterEach(() => { cleanup(); resetScreen(); });

const funds = "funds" as ResourceId;
const pay = (from: typeof republic, to: typeof republic, amount: number): Clause => ({ amount, from, resourceId: funds, to, type: "transfer" });
const board = started();

describe("what the host refused, in place", () => {
  const draftOf = (state: GameState) => state;
  const send = async () => {
    const state = draftOf(started());
    const store = planningStore(state);
    inStore(store, <Live />);
    act(() => { openSide(north); });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Give notice|Propose a treaty/u }));
    return { store, user };
  };

  it("words a treaty refusal, an ended turn and any other no", async () => {
    const { store } = await send();
    act(() => { store.dispatch(commandRefused({ refusal: { code: "bad-treaty", refusal: { code: "draft-changed" } } as never })); });
    expect(await screen.findByRole("alert")).toHaveTextContent("The treaty was changed after you read it.");
    act(() => { store.dispatch(commandRefused({ refusal: { code: "turn-ended" } })); });
    await waitFor(() => { expect(screen.getByRole("alert")).toHaveTextContent("Your turn is over."); });
    act(() => { store.dispatch(commandRefused({ refusal: { code: "unknown-action", online: true } })); });
    await waitFor(() => { expect(screen.getByRole("alert")).toHaveTextContent("The host would not take it."); });
  });
});

describe("a notice already given, and a demand seen from its target", () => {
  it("says so, and takes it back", async () => {
    const base = diplomacyOf(board);
    const state = withDiplomacy(board, { ...base, intents: [{ by: republic, how: "notice", id: "t1" }], treaties: [{ author: republic, clauses: [{ a: republic, b: north, type: "trade-agreement" }], endTurn: 9, id: "t1", parties: [republic, north], signedTurn: 1 }] });
    const store = planningStore(state);
    inStore(store, <Live />);
    act(() => { openSide(north); });
    expect(screen.getByRole("status")).toHaveTextContent(/You gave notice\. It ends on turn \d+\./u);
    await userEvent.setup().click(screen.getByRole("button", { name: "Take it back" }));
    await waitFor(() => { expect(store.getState().game.view?.state.diplomacy?.intents ?? []).toEqual([]); });
  });

  it("shows the threatened place to the target, who may sign or refuse", () => {
    const made = createDraft(spainFull, board, north, { clauses: [pay(republic, north, 3)], lifetime: 2, parties: [north, republic], ultimatum: { orders: [], threat: "madrid" as never } });
    if (!made.ok) throw new Error(JSON.stringify(made.refusal));
    const store = planningStore(made.state);
    inStore(store, <Live />);
    act(() => { openDraft(made.draftId); });
    expect(screen.getByRole("heading", { name: /A demand with a threat from/u })).toBeInTheDocument();
    expect(screen.getByText("It threatens Madrid.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change the terms" })).toBeNull();
  });

  it("shows an empty card where the draft is gone", () => {
    inStore(planningStore(board), <Live />);
    act(() => { openDraft("gone"); });
    expect(screen.getByText("No treaties are waiting.")).toBeInTheDocument();
    expect(south).toBe("south");
  });
});
