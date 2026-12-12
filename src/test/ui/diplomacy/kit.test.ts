// diplomacy-ui: the clause kit and the screen's words, branch by branch.
import { describe, expect, it } from "vitest";
import { diplomacyOf, withDiplomacy } from "../../../main/engine/diplomacy/state";
import type { Clause, FactionId, GameState, LedgerEntry, ResourceId } from "../../../main/engine/types";
import {
  bodyClauses,
  choiceOf,
  counterpart,
  groundOf,
  hasCounterpart,
  type Kit,
  joinable,
  menuFor,
  myPacts,
  sectionOf,
  startClause,
  tradeableItems,
  withCounterpart
} from "../../../main/presentation/screens/diplomacy/clauseKit";
import {
  endable,
  historyWith,
  markOf,
  queuedFor,
  sideRows,
  stanceOf,
  trustIn
} from "../../../main/presentation/screens/diplomacy/model";
import { openDraft, openList, openSide, openTalk } from "../../../main/screens/diplomacy/nav";
import { amendBuild } from "../../../main/presentation/screens/diplomacy/starts";
import { ledgerLine, stanceWord, trustWords } from "../../../main/presentation/screens/diplomacy/words";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { north, republic, south, spainFull, started } from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";

const funds = "funds" as ResourceId;
const rules = spainFull.diplomacy as NonNullable<typeof spainFull.diplomacy>;
const withPact = (
  state: GameState,
  members: FactionId[],
  type: "coalition" | "defensive" | "aggression" | "non-aggression" = "non-aggression"
): GameState =>
  withDiplomacy(state, {
    ...diplomacyOf(state),
    pacts: [{ endTurn: 9, id: "p1", members, signedTurn: 0, treatyId: "t1", type }]
  });
const kit = (state: GameState, others: FactionId[] = [north]): Kit => ({
  me: republic,
  others,
  rules,
  scenario: spainFull,
  state
});

describe("starting clauses", () => {
  const board = started();
  it("makes every kind for each section where it can be made", () => {
    for (const section of ["ask", "offer"] as const) {
      for (const choice of [
        "transfer",
        "subsidy",
        "hand-ground",
        "passage",
        "trade-agreement",
        "non-aggression",
        "defensive",
        "coalition",
        "joint-attack",
        "act-for-me",
        "open-books"
      ] as const) {
        const made = startClause(kit(board), section, choice);
        expect(made, `${section} ${choice}`).toBeDefined();
        if (made !== undefined) {
          expect(choiceOf(made)).toBe(choice);
          expect(hasCounterpart(made, republic)).toBe(counterpart(made, republic) !== undefined);
          const moved = withCounterpart(made, republic, south);
          if (counterpart(made, republic) !== undefined) expect(counterpart(moved, republic)).toBe(south);
          expect(["ask", "offer"]).toContain(sectionOf(made, republic));
        }
      }
    }
    expect(startClause(kit(board), "offer", "leave-pact")).toBeUndefined();
    expect(startClause(kit(board), "offer", "join-pact")).toBeUndefined();
    expect(startClause(kit(board), "offer", "give-item")).toBeUndefined();
  });

  it("leaves and joins the pacts you are in, and offers a join only to a table that holds the pact", () => {
    const pacted = withPact(board, [republic, north]);
    expect(myPacts(kit(pacted))).toHaveLength(1);
    expect(startClause(kit(pacted), "offer", "leave-pact")).toMatchObject({ party: republic, type: "leave-pact" });
    expect(joinable(kit(pacted))).toHaveLength(0);
    const three = withPact(board, [republic, north]);
    expect(joinable(kit(three, [north, south]))).toHaveLength(1);
    expect(startClause(kit(three, [north, south]), "offer", "join-pact")).toMatchObject({
      pactId: "p1",
      type: "non-aggression"
    });
    expect(menuFor(kit(three, [north, south]), "offer")).toContain("join-pact");
    expect(joinable(kit(withPact(board, [republic, north], "aggression"), [north, south]))).toHaveLength(0);
  });

  it("reads ground held, whole and in parts, and strips or sets the secret mark", () => {
    expect(groundOf(spainFull, board, republic).length).toBeGreaterThan(0);
    const clause: Clause = { amount: 1, from: republic, resourceId: funds, secret: true, to: north, type: "transfer" };
    expect(bodyClauses([clause], [], false)[0]).not.toHaveProperty("secret");
    expect(bodyClauses([], [clause], true)[0]).toHaveProperty("secret", true);
    expect(tradeableItems(spainFull, board, republic, "ask").length).toBeGreaterThan(0);
    expect(counterpart({ members: [republic, north], type: "non-aggression" }, republic)).toBeUndefined();
    expect(withCounterpart({ members: [republic, north], type: "non-aggression" }, republic, south)).toMatchObject({
      members: [republic, north]
    });
    for (const clause of [
      { attackers: [republic, north], territoryId: "madrid", turn: 2, type: "joint-attack" },
      { pactId: "p", party: republic, type: "leave-pact" },
      { shown: north, type: "open-books", viewer: republic },
      {
        action: { kind: "raid", territoryId: "madrid" },
        actor: north,
        amount: 1,
        payer: republic,
        resourceId: funds,
        turn: 2,
        type: "act-for-me"
      }
    ] as unknown as Clause[])
      expect(sectionOf(clause, republic)).toBeDefined();
    expect(sectionOf({ shown: republic, type: "open-books", viewer: north }, republic)).toBe("offer");
  });
});

describe("the model", () => {
  const board = withPact(started(), [republic, south]);
  it("reads stance, trust, rows and history", () => {
    // Spain starts with every pair of sides at war; without the wars, a rival.
    expect(stanceOf(spainFull, board, republic, south)).toBe("war");
    expect(stanceOf(spainFull, withDiplomacy(board, { ...diplomacyOf(board), wars: [] }), republic, south)).toBe(
      "rival"
    );
    expect(
      sideRows(spainFull, board, republic)
        .map((row) => row.faction.id)
        .sort()
    ).toEqual([north, south]);
    expect(trustIn(spainFull, board, north, republic)).toBe(35);
    const entries: LedgerEntry[] = [
      { change: -5, from: south, kind: "notice", to: republic, turn: 2 },
      { change: 2, kind: "kept", turn: 3 }
    ];
    const state = withDiplomacy(board, { ...diplomacyOf(board), trust: { entries, values: {} } });
    expect(historyWith(state, republic, south)).toHaveLength(1);
    expect(queuedFor(state, republic)).toEqual([]);
    expect(endable(state, republic, south).pacts).toHaveLength(1);
    const made = createDraft(spainFull, board, republic, {
      clauses: [{ amount: 1, from: republic, resourceId: funds, to: north, type: "transfer" }],
      lifetime: 2,
      parties: [republic, north]
    });
    if (!made.ok) throw new Error("refused");
    const draft = diplomacyOf(made.state).drafts[0];
    expect(draft === undefined ? "" : markOf(draft, republic)).toBe("unmarked");
  });
});

describe("the words", () => {
  const entry = (kind: LedgerEntry["kind"], change = 3): LedgerEntry => ({
    change,
    from: north,
    kind,
    to: republic,
    turn: 4
  });
  it("word every kind of ledger line", () => {
    for (const kind of ["kept", "carried-out", "notice", "ultimatum", "war"] as const)
      expect(ledgerLine(spainFull, entry(kind)).text).toContain("Northern");
    expect(ledgerLine(spainFull, { change: 0, kind: "kept", turn: 1 }).text).toBe(t("diplomacyScreen.ledger.keptAll"));
    expect(ledgerLine(spainFull, entry("broke", -40)).change).toContain("40");
    for (const breach of [
      "raided",
      "passage-abused",
      "passage-revoked",
      "joint-attack-missed",
      "defence-missed",
      "left-without-notice",
      "stayed-in-pact",
      "payment-missed",
      "action-undelivered"
    ] as const)
      expect(ledgerLine(spainFull, { ...entry("broke"), breach }).text).toMatch(/by \w/u);
    expect(stanceWord("war")).toBe("At war");
    expect(trustWords(40)).toBe(t("diplomacyScreen.trust", { trust: "40" }));
  });
  it("move the tab between its places", () => {
    expect(openSide(north).payload).toEqual({ id: north, view: "side" });
    expect(openDraft("d").payload).toEqual({ id: "d", view: "draft" });
    expect(openList("sent").payload).toEqual({ note: "sent", view: "list" });
    expect(openList().payload).toEqual({ view: "list" });
    expect(openTalk("groups").payload).toEqual({ view: "groups" });
    expect(openTalk("table").payload).toEqual({ id: "table", view: "channel" });
  });
  it("open a demand being changed with its terms, orders and threat", () => {
    const made = createDraft(spainFull, started(), republic, {
      clauses: [{ amount: 1, from: republic, resourceId: funds, secret: true, to: north, type: "transfer" }],
      lifetime: 2,
      parties: [republic, north],
      ultimatum: { orders: [], threat: "madrid" as never }
    });
    if (!made.ok) throw new Error(JSON.stringify(made.refusal));
    const draft = diplomacyOf(made.state).drafts[0];
    if (draft === undefined) throw new Error("no draft");
    const build = amendBuild(draft, republic);
    expect(build).toMatchObject({ amend: { id: draft.id }, demand: true, kept: [], offers: [], others: [north] });
    expect(build.asks).toEqual(draft.clauses);
    expect(build.threat).toBe("madrid");
  });
});
