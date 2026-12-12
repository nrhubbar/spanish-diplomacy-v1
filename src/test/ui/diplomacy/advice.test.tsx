// @vitest-environment jsdom
// diplomacy-ui: "What would they say?" is the host's answer: each verdict band, public reasons for or against and the one generic private line, suggestions that apply, the host's refusals said in place, only the open seat asking, a pause before asking, and no number.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyEdit } from "../../../main/ai/diplomacy/suggest";
import type { Clause, DraftBody, Edit, ResourceId } from "../../../main/engine/types";
import type { Advice, AskerAdvice } from "../../../main/game/advice";
import type { GameClient } from "../../../main/game/client";
import { applyFix } from "../../../main/screens/diplomacy/computer";
import { DiplomacyProvider } from "../../../main/screens/diplomacy/context";
import { openSide } from "../../../main/screens/diplomacy/nav";
import { askAfterMs, Opinions } from "../../../main/screens/diplomacy/Opinions";
import { recordOf, shippedRegistry, testHost } from "../../support/support";
import {
  adviseWith,
  inStore,
  Live,
  north,
  planningStore,
  republic,
  resetScreen,
  sessionOf,
  south,
  spainFull,
  started,
  withStore,
  toScreen
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";
import "../../../main/i18n/en/aiDiplomacy";
import "../../../main/i18n/en/card";

afterEach(() => {
  cleanup();
  resetScreen();
  vi.useRealTimers();
});

const funds = "funds" as ResourceId;
const pay = (from: typeof republic, to: typeof republic, amount: number): Clause => ({
  amount,
  from,
  resourceId: funds,
  to,
  type: "transfer"
});
const body: DraftBody = { clauses: [pay(north, republic, 5)], lifetime: 3, parties: [republic, north] };

/** The numbers a score would show: a signed figure, "points" or "score". */
const numberish = /[+−-]\d|\bpoints?\b|\bscore\b/iu;

function shown(advice: Advice) {
  const store = planningStore(started());
  adviseWith(() => Promise.resolve(advice));
  const sess = sessionOf(store);
  const context = {
    act: true,
    assignments: sess.game.assignments,
    committed: new Set<never>(),
    plan: [],
    scenario: spainFull,
    state: sess.game.state,
    viewer: republic
  };
  const view = inStore(
    store,
    <DiplomacyProvider value={context}>
      <Opinions body={body} onFix={() => undefined} />
    </DiplomacyProvider>
  );
  return { store, view, user: userEvent.setup() };
}

const ok = (...advice: AskerAdvice[]): Advice => ({ advice, ok: true });
const band = (
  verdict: AskerAdvice["verdict"],
  reasons: AskerAdvice["reasons"] = [],
  suggestions: AskerAdvice["suggestions"] = []
): AskerAdvice => ({ faction: north, reasons, suggestions, verdict });

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }));
}

describe("the verdict bands", () => {
  it("says will sign, with no reasons", async () => {
    const { user } = shown(ok(band("sign")));
    await open(user);
    expect(
      await screen.findByText(t("diplomacyScreen.willSign", { name: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("says might sign, with only the reasons against", async () => {
    const { user } = shown(
      ok(
        band("close", [
          { amount: -1, code: "margin" },
          { amount: 1, code: "patron", side: republic }
        ])
      )
    );
    await open(user);
    expect(
      await screen.findByText(t("diplomacyScreen.mightSign", { name: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    expect(await screen.findByText(t("aiDiplomacy.margin"))).toBeInTheDocument();
    expect(screen.queryByText(/patron|friend/iu)).toBeNull();
  });

  it("says would refuse, the public reasons, and the changes that would help", async () => {
    const add: Clause = pay(republic, north, 10);
    const { user } = shown(
      ok(
        band(
          "refuse",
          [{ amount: -1, code: "veto-poor" }],
          [
            {
              body: { ...body, clauses: [...body.clauses, add] },
              code: "add-payment",
              edit: { clause: add, kind: "add" }
            }
          ]
        )
      )
    );
    await open(user);
    expect(
      await screen.findByText(t("diplomacyScreen.wouldRefuse", { name: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    expect(await screen.findByText(t("aiDiplomacy.poor"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Add this: / })).toBeInTheDocument();
  });

  it("shows the private reason as given: one generic line, nothing explained", async () => {
    const { user } = shown(ok(band("refuse", [{ amount: -1, code: "private" }])));
    await open(user);
    expect(await screen.findByText(t("aiDiplomacy.private"))).toBeInTheDocument();
    expect(screen.getByText(t("diplomacyScreen.noFix"))).toBeInTheDocument();
  });

  it("never shows a number a score would give", async () => {
    const { user } = shown(
      ok(
        band("refuse", [
          { amount: -1, code: "margin" },
          { amount: -1, code: "private" },
          { amount: -1, code: "veto-poor" }
        ])
      )
    );
    await open(user);
    await screen.findByText(t("aiDiplomacy.poor"));
    expect(document.querySelector(".dip-opinions")?.textContent).not.toMatch(numberish);
  });
});

describe("what the host will not answer, said in place", () => {
  it.each([
    [{ code: "not-your-seat" } as const, "Only the faction whose turn is open can ask."],
    [{ code: "turn-ended" } as const, "Your turn is over."],
    [{ code: "lifetime-out-of-range", max: 10 } as const, "A treaty lasts between 1 and 10 turns."]
  ])("%j", async (refusal, words) => {
    const { user } = shown({ ok: false, refusal });
    await open(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
  });

  it("is refused when no host has given its answer (an online game)", async () => {
    const store = planningStore(started());
    const sess = sessionOf(store);
    adviseWith(undefined);
    const context = {
      act: true,
      assignments: sess.game.assignments,
      committed: new Set<never>(),
      plan: [],
      scenario: spainFull,
      state: sess.game.state,
      viewer: republic
    };
    inStore(
      store,
      <DiplomacyProvider value={context}>
        <Opinions body={body} onFix={() => undefined} />
      </DiplomacyProvider>
    );
    await userEvent.setup().click(screen.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t("diplomacyScreen.adviceNotSeat"));
  });
});

describe("when the host is asked", () => {
  it("only after the draft has stood still, once, and never while the drop-down is closed", () => {
    const ask = vi.fn<GameClient["advise"]>(() => Promise.resolve(ok(band("sign"))));
    const store = planningStore(started());
    adviseWith(ask);
    const sess = sessionOf(store);
    const context = {
      act: true,
      assignments: sess.game.assignments,
      committed: new Set<never>(),
      plan: [],
      scenario: spainFull,
      state: sess.game.state,
      viewer: republic
    };
    const draw = (next: DraftBody) => (
      <DiplomacyProvider value={context}>
        <Opinions body={next} onFix={() => undefined} />
      </DiplomacyProvider>
    );
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const view = inStore(store, draw(body));
    act(() => {
      vi.advanceTimersByTime(askAfterMs + 150);
    });
    expect(ask).not.toHaveBeenCalled();
    // userEvent waits on the real clock between steps, which a fake clock would hold forever.
    fireEvent.click(screen.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }));
    view.rerender(withStore(store, draw({ ...body, lifetime: 4 })));
    view.rerender(withStore(store, draw({ ...body, lifetime: 5 })));
    expect(ask).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(askAfterMs);
    });
    expect(ask).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(askAfterMs + 150);
    });
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("through the real host", () => {
  const ask = async () => {
    const user = userEvent.setup();
    inStore(planningStore(started()), <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.propose") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToAsk") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }));
    await open(user);
    return user;
  };

  it("refuses a one-sided ask, gives public reasons, and a fix that makes it pass", async () => {
    const user = await ask();
    expect(
      await screen.findByText(t("diplomacyScreen.wouldRefuse", { name: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    const opinions = document.querySelector(".dip-opinions") as HTMLElement;
    expect(opinions.textContent).not.toMatch(/\bscore\b|\bpoints?\b/iu);
    await user.click(await within(opinions).findByRole("button", { name: /^Add this: / }));
    expect(
      await screen.findByText(t("diplomacyScreen.willSign", { name: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.summaryHeading") }).parentElement).toHaveTextContent(
      t("diplomacyScreen.summaryOffer", { clauses: "Republican Government gives Northern Insurgent Command" })
    );
  });

  it("lets only the open seat ask: another person's seat, and a computer's, are refused", async () => {
    const registry = shippedRegistry();
    const state = started();
    const store = planningStore(state, [], [], [north]);
    const session = sessionOf(store);
    const host = testHost(registry);
    host.adopt(recordOf(session, spainFull), republic);
    expect((await host.advise(republic, body)).ok).toBe(true);
    expect(await host.advise(north, { ...body, parties: [north, republic] })).toEqual({
      ok: false,
      refusal: { code: "not-your-seat" }
    });
    expect(await host.advise(south, { ...body, parties: [south, republic] })).toEqual({
      ok: false,
      refusal: { code: "not-your-seat" }
    });
  });

  it("applies the host's changes as the AI's own applyEdit does", () => {
    const edits: Edit[] = [
      { clause: pay(republic, north, 3), kind: "add" },
      { clause: pay(north, republic, 9), index: 0, kind: "raise" },
      { index: 0, kind: "drop" },
      { kind: "lifetime", lifetime: 7 }
    ];
    for (const edit of edits) expect(applyFix(body, edit)).toEqual(applyEdit(body, edit));
  });
});

describe("an online game", () => {
  it("asks the game's client, and says what it answers", async () => {
    const store = planningStore(started());
    const advise = vi.fn(() => Promise.resolve(ok(band("sign"))));
    const sess = sessionOf(store);
    const context = {
      act: true,
      assignments: sess.game.assignments,
      committed: new Set<never>(),
      plan: [],
      scenario: spainFull,
      state: sess.game.state,
      viewer: republic
    };
    adviseWith(advise);
    inStore(
      store,
      <DiplomacyProvider value={context}>
        <Opinions body={body} onFix={() => undefined} />
      </DiplomacyProvider>
    );
    await userEvent.click(screen.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }));
    expect(
      await screen.findByText(t("diplomacyScreen.willSign", { name: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    expect(advise).toHaveBeenCalledWith(republic, body);
  });

  it("says so when the server cannot be asked, and drops the older answer", async () => {
    const store = planningStore(started());
    const advise = vi
      .fn()
      .mockResolvedValueOnce(ok(band("sign")))
      .mockRejectedValueOnce(new Error("down"));
    const sess = sessionOf(store);
    const context = {
      act: true,
      assignments: sess.game.assignments,
      committed: new Set<never>(),
      plan: [],
      scenario: spainFull,
      state: sess.game.state,
      viewer: republic
    };
    adviseWith(advise);
    const tree = (clauses: number) => (
      <DiplomacyProvider value={context}>
        <Opinions body={{ ...body, lifetime: clauses }} onFix={() => undefined} />
      </DiplomacyProvider>
    );
    const view = inStore(store, tree(3));
    await userEvent.click(screen.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }));
    expect(
      await screen.findByText(t("diplomacyScreen.willSign", { name: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    view.rerender(withStore(store, tree(4)));
    expect(await screen.findByRole("alert")).toHaveTextContent(t("diplomacyScreen.adviceUnavailable"));
    expect(screen.queryByText(t("diplomacyScreen.willSign", { name: "Northern Insurgent Command" }))).toBeNull();
  });
});
