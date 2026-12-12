import { describe, expect, it } from "vitest";
import { judgeStatements } from "../../../main/ai/chat/judge";
import { attacksOf } from "../../../main/ai/chat/plan";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import type { AirMissionOrder, ChatState, GameState, StatedIntention, TurnOutcome } from "../../../main/engine/types";
import { giveGround } from "../diplomacy/support";
import { attackOn, board, f, planFor, spainScenario, withPact } from "./support";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];

const said = (extra: Partial<StatedIntention>): StatedIntention => ({
  channel: "pair:republic:north",
  claim: "no-trust",
  intent: "attack",
  message: "2",
  side: republic,
  speaker: north,
  to: republic,
  truth: false,
  turn: 1,
  channelKind: "pair",
  ...extra
});
const chatWith = (
  log: readonly StatedIntention[],
  channels: ChatState["channels"] = [
    { id: "pair:republic:north", kind: "pair", members: [republic, north], messages: [], next: 1 }
  ]
): GameState => ({ ...board(spain), chat: { channels, log, mutes: [], reports: [] } });
const order = attackOn(spain, board(spain), north, republic);
const attacking = { [north]: order === undefined ? [] : [order] };
const broke: TurnOutcome = {
  breach: { against: [republic], breaker: north, kind: "attacked", ref: "p1", turn: 1 },
  kind: "promise-broken"
};

describe("what a computer stated is judged by what it did", () => {
  it("has nothing to judge without a log, or with a log of another turn", () => {
    expect(judgeStatements(spain, board(spain), attacking, [])).toEqual([]);
    expect(judgeStatements(spain, chatWith([said({ turn: 5 })]), attacking, [])).toEqual([]);
  });

  it("reports 'I will not attack X' broken by an attack on X, to those who heard it, and nothing for one kept", () => {
    const [outcome] = judgeStatements(spain, chatWith([said({})]), attacking, []);
    expect(outcome).toEqual({
      audience: [republic, north],
      channel: "pair",
      claim: "no-trust",
      intent: "attack",
      kind: "statement-broken",
      side: republic,
      speaker: north,
      stated: 1,
      to: republic
    });
    expect(judgeStatements(spain, chatWith([said({})]), { [north]: [] }, [])).toEqual([]);
    expect(judgeStatements(spain, chatWith([said({ claim: "no-pact" })]), { [north]: [] }, [])).toEqual([]);
  });

  it("reports 'I will attack X' and 'I will join you against X' broken by no attack on X, and kept by one", () => {
    const yes = judgeStatements(
      spain,
      chatWith([
        said({ claim: "yes", truth: true }),
        said({ claim: "yes", intent: "join", side: south, to: republic })
      ]),
      { [north]: [] },
      []
    );
    expect(yes.map((outcome) => outcome.intent)).toEqual(["attack", "join"]);
    expect(judgeStatements(spain, chatWith([said({ claim: "yes" })]), attacking, [])).toEqual([]);
    expect(
      judgeStatements(spain, chatWith([said({ claim: "yes", intent: "join", side: republic })]), attacking, [])
    ).toEqual([]);
    // A speaker with no orders at all did not attack.
    expect(judgeStatements(spain, chatWith([said({})]), {}, [])).toEqual([]);
    expect(judgeStatements(spain, chatWith([said({ claim: "yes" })]), {}, [])).toHaveLength(1);
  });

  it("reports 'I will keep my promise to X' broken by a broken promise to X, and only that", () => {
    const keep = said({ claim: "yes", intent: "keep" });
    expect(judgeStatements(spain, chatWith([keep]), attacking, [broke]).map((outcome) => outcome.intent)).toEqual([
      "keep"
    ]);
    expect(judgeStatements(spain, chatWith([keep]), attacking, [])).toEqual([]);
    expect(
      judgeStatements(spain, chatWith([keep]), attacking, [{ ...broke, breach: { ...broke.breach, breaker: south } }])
    ).toEqual([]);
    expect(judgeStatements(spain, chatWith([{ ...keep, claim: "no" }]), attacking, [broke])).toEqual([]);
    expect(judgeStatements(spain, chatWith([said({ claim: "yes", intent: "pact" })]), attacking, [])).toEqual([]);
  });

  it("tells the table, a group or a pair channel's own audience, as fixed when it was said, and says a thing once", () => {
    const table = judgeStatements(spain, chatWith([said({ channel: "table", channelKind: "table" })]), attacking, []);
    expect(table[0]).toMatchObject({ audience: [republic, north, south], channel: "table" });
    const group = judgeStatements(
      spain,
      chatWith([said({ channel: "group:abc", channelKind: "group", audience: [republic, north] })]),
      attacking,
      []
    );
    expect(group[0]).toMatchObject({ audience: [republic, north], channel: "group" });
    expect(judgeStatements(spain, chatWith([said({}), said({ message: "4" })]), attacking, [])).toHaveLength(1);
  });

  it("tells each group its own line: the same statement in two groups is two lines, each to its own members, and one in the table and in the pair too", () => {
    const [a, b] = [
      said({ channel: "group:a", channelKind: "group", audience: [republic, north] }),
      said({ channel: "group:b", channelKind: "group", audience: [republic, north, south] })
    ];
    const lines = judgeStatements(
      spain,
      chatWith([a, b, said({ channel: "table", channelKind: "table" }), said({})]),
      attacking,
      []
    );
    expect(lines.map((line) => [line.channel, line.audience])).toEqual([
      ["group", [republic, north]],
      ["group", [republic, north, south]],
      ["table", [republic, north, south]],
      ["pair", [republic, north]]
    ]);
  });

  it("judges only against what the audience could see: a secret breach neither adds a line nor takes one away", () => {
    const secret: TurnOutcome = {
      breach: { against: [republic], breaker: north, kind: "attacked", ref: "p1", secret: true, turn: 1 },
      kind: "promise-broken"
    };
    const open: TurnOutcome = {
      breach: { against: [republic], breaker: north, kind: "attacked", ref: "p2", turn: 1 },
      kind: "promise-broken"
    };
    const keep = said({ claim: "yes", intent: "keep", channel: "table", channelKind: "table" });
    const lines = (outcomes: readonly TurnOutcome[]): number =>
      judgeStatements(spain, chatWith([keep]), attacking, outcomes).length;
    // At the table: a public breach gives the line whether or not a secret one also happened, and a secret one alone gives none.
    expect([lines([]), lines([secret]), lines([open]), lines([open, secret]), lines([secret, open])]).toEqual([
      0, 0, 1, 1, 1
    ]);
    // In the pair of its two parties the secret breach is theirs to see.
    const pair = said({ claim: "yes", intent: "keep" });
    expect(judgeStatements(spain, chatWith([pair]), attacking, [secret]).map((outcome) => outcome.audience)).toEqual([
      [republic, north]
    ]);
  });

  it("never widens the audience: a pair channel the game has since dropped still reaches only its two, whoever floods what", () => {
    // No channel is on the board any more (emptied, or trimmed): the report still goes to the speaker and the asker alone.
    const [outcome] = judgeStatements(spain, chatWith([said({ channel: "pair:republic:north" })], []), attacking, []);
    expect(outcome?.audience).toEqual([republic, north]);
    expect(outcome?.channel).toBe("pair");
    const [grouped] = judgeStatements(
      spain,
      chatWith([said({ channel: "group:gone", channelKind: "group", audience: [republic, north] })], []),
      attacking,
      []
    );
    expect(grouped?.audience).toEqual([republic, north]);
  });

  it("never publishes a secret breach: a promise broken in a secret clause is told only to its parties, and not at the table", () => {
    const secret: TurnOutcome = {
      breach: { against: [republic], breaker: north, kind: "attacked", ref: "p1", secret: true, turn: 1 },
      kind: "promise-broken"
    };
    const keep = said({ claim: "yes", intent: "keep", channel: "table", channelKind: "table" });
    expect(judgeStatements(spain, chatWith([keep]), attacking, [secret])).toEqual([]);
    expect(
      judgeStatements(spain, chatWith([{ ...keep, channel: "pair:republic:north", channelKind: "pair" }]), attacking, [
        secret
      ]).map((outcome) => outcome.audience)
    ).toEqual([[republic, north]]);
    expect(
      judgeStatements(spain, chatWith([keep]), attacking, [
        { ...secret, breach: { against: [republic], breaker: north, kind: "attacked", ref: "p1", turn: 1 } }
      ])
    ).toHaveLength(1);
  });
});

describe("what an attack is", () => {
  it("counts a raid on another side's site, and not one on the computer's own", () => {
    const state = board(spain);
    const raid: AirMissionOrder = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "raid", subTerritoryId: "burgos" as never },
      unitId: "rep-breguet-bombers" as never
    };
    const found = attacksOf(spain, state, republic, [raid]);
    expect([...found.keys()]).toEqual([north]);
    expect(attacksOf(spain, state, north, [raid]).size).toBe(0);
  });
});

describe("why it refused, by what weighed most", () => {
  const draftState = (state: GameState, clauses: Parameters<typeof createDraft>[3]["clauses"]) => {
    const made = createDraft(spain, state, republic, { clauses, lifetime: 3, parties: [republic, north] });
    if (!made.ok) throw new Error(JSON.stringify(made.refusal));
    return made.state;
  };
  const why = (state: GameState) =>
    planFor(spain, state, north, republic, { intent: "why" }, { orders: [] }, [north, republic], 0.5).truth;

  it("names war, a gift over the cap, a leader that is too far ahead, and a margin", () => {
    const warring: GameState = {
      ...board(spain),
      diplomacy: { drafts: [], next: {}, treaties: [], wars: [[north, republic]] }
    };
    expect(
      why(
        draftState(warring, [{ amount: 1, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }])
      )
    ).toMatchObject({ claim: "war", side: republic });
    // A gift that was within the giver's means when it was drafted, and is not now that its income has fallen.
    const drafted = draftState(board(spain), [
      { amount: 9, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }
    ]);
    const northern = spain.territories
      .map((territory) => territory.id)
      .filter((id) => (board(spain).control[id] as { factionId?: string }).factionId === "north");
    expect(why(giveGround(spain, drafted, northern, south)).claim).toBe("cap");
    const everything = spain.territories.map((territory) => territory.id);
    const ahead = giveGround(spain, board(spain), everything.slice(1), republic);
    const lead = why(
      draftState(ahead, [{ amount: 1, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }])
    );
    expect(lead).toMatchObject({ claim: "leader", side: republic });
    expect(
      why(
        draftState(withPact(board(spain), [north, republic]), [
          { amount: 1, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }
        ])
      ).claim
    ).not.toBe("none");
    // A small gift with nothing in return falls short by a margin (a trade pays each side now, so it is no example).
    expect(
      why(
        draftState(board(spain), [
          { amount: 1, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }
        ])
      ).claim
    ).toMatch(/margin|other|leader|wary|war/u);
  });
});
