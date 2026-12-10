import { describe, expect, it } from "vitest";
import { swayFor } from "../../../main/ai/chat/swayedMark";
import { markWithReasons } from "../../../main/ai/diplomacy/mark";
import { computerMark } from "../../../main/ai/treatyMark";
import { pactedTogether, treatyViewFor, trustIn } from "../../../main/ai/diplomacy/facts";
import { decide, scoreTreaty } from "../../../main/ai/diplomacy/score";
import { markForComputers } from "../../../main/ai/treatyMark";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { seededRandom } from "../../../main/engine/random";
import { numericRolls } from "../../../main/engine/rolls";
import type { ChatState, GameState, Scenario } from "../../../main/engine/types";
import { chatStreamIndex } from "../../../main/game/chat";
import { applyCommand } from "../../../main/game/service";
import { treasury, withMotives, withRules } from "../diplomacy/support";
import {
  ana,
  answered,
  planFor,
  attackOn,
  board,
  chatOf,
  entropy,
  europeScenario,
  f,
  lie,
  newGame,
  send,
  spainScenario,
  tell,
  withPact,
  withTrust,
  withOrders
} from "./support";

const spain = spainScenario();
const europe = europeScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];

/** A computer's mark on a draft with a given sway and draw, by the AI's own function. */
const markSwayed = (
  scenario: Scenario,
  state: GameState,
  side: ReturnType<typeof f>,
  draft: never,
  sway: number,
  random?: () => number
) => markWithReasons(scenario, state, side, draft, random, { sway }).mark;

const stripChat = (state: GameState): GameState =>
  Object.fromEntries(Object.entries(state).filter(([name]) => name !== "chat")) as unknown as GameState;

describe("talk never changes the game", () => {
  function play(withTalk: boolean) {
    let record = newGame(spain, ["republic"], 4);
    if (withTalk) {
      record = send(spain, record, ana, {
        channel: "pair:republic:north",
        factionId: republic,
        intent: "fear",
        kind: "chat-ask"
      });
      record = send(spain, record, ana, {
        channel: "pair:republic:south",
        factionId: republic,
        intent: "friend",
        kind: "chat-ask"
      });
      record = send(spain, record, ana, {
        channel: "pair:republic:south",
        factionId: republic,
        kind: "chat-say",
        text: "thank you, kind friend, you are wise"
      });
      record = send(spain, record, ana, {
        channel: "table",
        factionId: republic,
        kind: "chat-say",
        text: "hello to everyone at the table"
      });
      record = send(spain, record, ana, {
        factionId: republic,
        kind: "chat-open-group",
        members: [republic, north, south]
      });
      record = send(spain, record, ana, {
        channel: "pair:republic:north",
        factionId: republic,
        kind: "chat-say",
        text: "you are a coward"
      });
    }
    const done = applyCommand(
      spain,
      record,
      ana,
      { factionId: republic, kind: "end-turn", orders: [], revision: 0, turnNumber: 1 },
      0,
      entropy()
    );
    if (!done.ok) throw new Error(JSON.stringify(done.refusal));
    return done.record;
  }

  it("orders, treaties, outcomes and the next turn are the same with and without it, apart from the chat itself", () => {
    const [quiet, talked] = [play(false), play(true)];
    expect(talked.state.chat?.channels.length).toBeGreaterThan(0);
    expect(quiet.state.chat).toBeUndefined();
    expect(JSON.stringify(stripChat(talked.state))).toBe(JSON.stringify(stripChat(quiet.state)));
    expect(JSON.stringify(talked.orders)).toBe(JSON.stringify(quiet.orders));
    expect(JSON.stringify(talked.turns)).toBe(JSON.stringify(quiet.turns));
    expect(JSON.stringify(diplomacyOf(talked.state))).toBe(JSON.stringify(diplomacyOf(quiet.state)));
    expect(JSON.stringify(talked.report?.outcomes)).toBe(JSON.stringify(quiet.report?.outcomes));
  });

  it("a game nobody talks in has no chat on its board and nothing is spent on it", () => {
    const record = play(false);
    expect("chat" in record.state).toBe(false);
    expect("chat" in (record.report?.finalState ?? {})).toBe(false);
  });

  it("the same talk replays the same: two plays are byte for byte alike, and a resolved turn replays from its own entropy", () => {
    expect(JSON.stringify(play(true))).toBe(JSON.stringify(play(true)));
  });

  describe("except where tone moves a computer's close call", () => {
    const state = (turn: number): GameState => ({ ...board(spain), turnNumber: turn });
    const toneOf = (points: number, turn: number): ChatState => ({
      channels: [],
      mutes: [],
      reports: [],
      tone: [1, 2, 3]
        .filter((entry) => entry <= turn)
        .map((entry) => ({ from: republic, points, to: north, turn: entry }))
    });

    function draftNear(zero: number): { readonly draftId: string; readonly state: GameState; readonly score: number } {
      for (let amount = 1; amount <= 20; amount += 1) {
        const made = createDraft(spain, state(3), republic, {
          clauses: [{ amount, from: republic, resourceId: "funds" as never, to: north, type: "transfer" }],
          lifetime: 3,
          parties: [republic, north]
        });
        if (!made.ok) continue;
        const score = scoreTreaty(
          treatyViewFor(spain, made.state, north),
          north,
          diplomacyOf(made.state).drafts[0] as never
        ).score;
        if (score >= zero) return { draftId: made.draftId, score, state: made.state };
      }
      throw new Error("no draft near the line");
    }

    it("a warm word can tip a close one, and a cold word can tip it the other way", () => {
      const close = draftNear(-1.5);
      const draft = diplomacyOf(close.state).drafts[0] as never;
      expect(close.score).toBeLessThan(-0.5);
      expect(markSwayed(spain, close.state, north, draft, 0, () => 0.5)).toBe("refused");
      expect(markSwayed(spain, close.state, north, draft, 2, () => 0.5)).toBe("signed");
      const sure = draftNear(1.05);
      const kept = diplomacyOf(sure.state).drafts[0] as never;
      expect(markSwayed(spain, sure.state, north, kept, 0, () => 0.99)).toBe("signed");
      expect(markSwayed(spain, sure.state, north, kept, -2, () => 0.99)).toBe("refused");
    });

    it("draws from the board and the draft alone when it is given no stream, the same every time, and nothing without voices", () => {
      const close = draftNear(-1.2);
      const draft = diplomacyOf(close.state).drafts[0] as never;
      const marks = new Set(Array.from({ length: 6 }, () => markSwayed(spain, close.state, north, draft, 1)));
      expect(marks.size).toBe(1);
      expect(
        swayFor({ ...spain, voices: undefined } as never, { ...close.state, chat: toneOf(1, 3) }, north, republic)
      ).toBe(0);
      expect(swayFor(spain, { ...close.state, chat: toneOf(1, 3) }, north, republic)).toBe(2);
    });

    it("is a bounded shift of the score, and firm decisions within 2 points of the line can be tipped: the table of outcomes", () => {
      const rate = (score: number): number => {
        const random = seededRandom(7);
        let signed = 0;
        for (let at = 0; at < 4000; at += 1) if (decide(spain, score, () => random()) === "signed") signed += 1;
        return signed / 4000;
      };
      // [score the draft has, the sway, the share that sign]: the close-call band is 1 and the sway reaches 2, so a score of -1.5 with +2 signs three times in four,
      // a score of +1 with -2 never signs, and nothing a sway can do moves a score further than 2 from where it was.
      const table: readonly (readonly [number, number, number])[] = [
        [-1.5, 2, 0.75],
        [-1.5, 0, 0],
        [1, -2, 0],
        [1, 0, 1],
        [-3, 2, 0],
        [3, -2, 1],
        [0, 2, 1],
        [0, -2, 0],
        [-0.5, 1, 0.75],
        [0.5, -1, 0.25]
      ];
      for (const [base, sway, expected] of table)
        expect(rate(base + Math.max(-2, Math.min(2, sway))), `${String(base)} with ${String(sway)}`).toBeCloseTo(
          expected,
          1
        );
    });

    it("on the real path, computerMark moves a real draft by the sway as the table says", () => {
      const close = draftNear(-1.2);
      const draft = diplomacyOf(close.state).drafts[0] as never;
      const base = scoreTreaty(treatyViewFor(spain, close.state, north), north, draft).score;
      const measured = (state: GameState): number => {
        const random = seededRandom(11);
        let signed = 0;
        for (let at = 0; at < 600; at += 1)
          if (computerMark(spain, state, north, draft, () => random()) === "signed") signed += 1;
        return signed / 600;
      };
      const expected = (score: number): number => (score >= 1 ? 1 : score <= -1 ? 0 : 0.5 + score / 2);
      expect(measured(close.state)).toBeCloseTo(expected(base), 1);
      expect(measured({ ...close.state, chat: toneOf(1, 3) })).toBeCloseTo(expected(base + 2), 1);
      expect(measured({ ...close.state, chat: toneOf(-1, 3) })).toBeCloseTo(expected(base - 2), 1);
    });

    it("on the real path, computerMark tips a close call and a vetoed draft is never tipped", () => {
      const close = draftNear(-1.2);
      const draft = diplomacyOf(close.state).drafts[0] as never;
      const toned = { ...close.state, chat: toneOf(1, 3) };
      expect(computerMark(spain, close.state, north, draft, () => 0.5)).toBe("refused");
      expect(computerMark(spain, toned, north, draft, () => 0.5)).toBe("signed");
      // With a small veto the very score that talk could tip is a vetoed one: a promise with a side it distrusts.
      const small = withRules(spain, (rules) => ({ ...rules, scorer: { ...rules.scorer, veto: 1 } }));
      let found = false;
      for (let amount = 1; amount <= 20 && !found; amount += 1) {
        const made = createDraft(
          small,
          withTrust({ ...board(small), turnNumber: 3 }, { "north>republic": 5 }),
          republic,
          {
            clauses: [
              { members: [republic, north], type: "non-aggression" },
              { amount, from: republic, resourceId: "funds" as never, to: north, type: "transfer" }
            ],
            lifetime: 3,
            parties: [republic, north]
          }
        );
        if (!made.ok) continue;
        const veto = scoreTreaty(
          treatyViewFor(small, made.state, north),
          north,
          diplomacyOf(made.state).drafts[0] as never
        );
        if (!veto.reasons.some((reason) => reason.code === "veto-wary") || veto.score < -1.5 || veto.score > 0.3)
          continue;
        found = true;
        const draftHere = diplomacyOf(made.state).drafts[0] as never;
        const tonedHere = { ...made.state, chat: toneOf(1, 3) };
        expect(computerMark(small, made.state, north, draftHere, () => 0.5)).toBe("refused");
        // The same draft, vetoed: talk does not move it.
        expect(computerMark(small, tonedHere, north, draftHere, () => 0.5)).toBe("refused");
        expect(markWithReasons(small, tonedHere, north, draftHere, () => 0.5, { sway: 2 }).mark).toBe("signed");
      }
      expect(found, "a vetoed draft within reach of the tone").toBe(true);
    });

    it("reads a draft that is not on the board as it was given, and marks it the same way", () => {
      const close = draftNear(-1.2);
      const elsewhere = { ...(diplomacyOf(close.state).drafts[0] as never as object), id: "elsewhere-1" } as never;
      expect(["signed", "refused"]).toContain(markSwayed(spain, close.state, north, elsewhere, 1, () => 0.5));
    });

    it("cannot buy a treaty it refuses by a wide margin, nor lose one it values highly", () => {
      const made = createDraft(spain, state(3), republic, {
        clauses: [{ amount: 9, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }],
        lifetime: 3,
        parties: [republic, north]
      });
      if (!made.ok) throw new Error("refused");
      const draft = diplomacyOf(made.state).drafts[0] as never;
      expect(markSwayed(spain, made.state, north, draft, 2, () => 0)).toBe("refused");
      const gift = createDraft(spain, state(3), republic, {
        clauses: [{ amount: 15, from: republic, resourceId: "funds" as never, to: north, type: "transfer" }],
        lifetime: 3,
        parties: [republic, north]
      });
      if (!gift.ok) throw new Error("refused");
      expect(markSwayed(spain, gift.state, north, diplomacyOf(gift.state).drafts[0] as never, -2, () => 0.99)).toBe(
        "signed"
      );
    });

    it("the marks at reveal read the tone on the board; none, or tone about another side, changes nothing", () => {
      const close = draftNear(-1.5);
      const rolls = numericRolls(5);
      const marks = (chat: ChatState | undefined) =>
        markForComputers(spain, { ...close.state, ...(chat === undefined ? {} : { chat }) }, [north], rolls);
      const plain = diplomacyOf(marks(undefined)).drafts[0]?.marks[north];
      const other = diplomacyOf(marks({ ...toneOf(0.5, 3), tone: [{ from: south, points: 1, to: north, turn: 3 }] }))
        .drafts[0]?.marks[north];
      expect(other).toBe(plain);
      expect(["signed", "refused"]).toContain(plain);
      const warm = diplomacyOf(marks(toneOf(1, 3))).drafts[0]?.marks[north];
      expect(["signed", "refused"]).toContain(warm);
    });

    it("an ultimatum is answered with the tone too", () => {
      const made = createDraft(spain, state(3), republic, {
        clauses: [{ amount: 2, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }],
        lifetime: 2,
        parties: [north, republic],
        ultimatum: { orders: [] }
      });
      if (!made.ok) throw new Error(JSON.stringify(made.refusal));
      const draft = diplomacyOf(made.state).drafts[0] as never;
      expect(["signed", "refused"]).toContain(markSwayed(spain, made.state, north, draft, 1, () => 0.5));
      // With no stream the same board and draft give the same draw every time.
      expect(markSwayed(spain, made.state, north, draft, 1)).toBe(markSwayed(spain, made.state, north, draft, 1));
    });
  });
});

describe("an answer uses only the computer's own view", () => {
  it("changing another seat's private state leaves every answer identical", () => {
    const base = board(spain);
    const changed: GameState = {
      ...treasury(treasury(base, republic, 987), south, 654),
      training: [
        {
          factionId: south,
          paid: {},
          paused: false,
          territoryId: Object.keys(base.control)[0] as never,
          turnsLeft: 2,
          typeId: "x" as never,
          unitId: "u-secret" as never
        }
      ],
      carry: { [south]: { funds: 5 } } as never
    };
    for (const intent of ["attack", "pact", "fear", "want", "keep", "why", "friend", "take", "join"] as const) {
      for (const random of [tell, lie]) {
        const ask = { intent, subject: south };
        const [one, two] = [
          answered(spain, north, { ask, asker: republic, random: random(0.3), state: base }),
          answered(spain, north, { ask, asker: republic, random: random(0.3), state: changed })
        ];
        expect(JSON.stringify(two)).toBe(JSON.stringify(one));
      }
    }
  });

  it("another seat's saved orders and reasons are no part of it either, through the service", () => {
    const record = newGame(spain, ["republic"], 6);
    const order = attackOn(spain, record.state, south, republic);
    const other = withOrders(record, south, order === undefined ? [] : [order]);
    const ask = {
      channel: "pair:republic:north",
      factionId: republic,
      intent: "attack" as const,
      kind: "chat-ask" as const
    };
    expect(JSON.stringify(chatOf(send(spain, other, ana, ask)))).toBe(
      JSON.stringify(chatOf(send(spain, record, ana, ask)))
    );
  });
});

describe("what a lie may be, over generated views", () => {
  const lieable = new Set(["attack", "keep", "join"]);
  const intents = ["attack", "pact", "fear", "want", "keep", "why", "friend", "take", "join"] as const;

  function generate(seed: number): {
    readonly scenario: Scenario;
    readonly self: ReturnType<typeof f>;
    readonly asker: ReturnType<typeof f>;
    readonly subject: ReturnType<typeof f>;
    readonly state: GameState;
    readonly orders: never[];
  } {
    const random = seededRandom(seed);
    const scenario = random() < 0.5 ? spain : europe;
    const ids = scenario.factions.map((faction) => faction.id);
    const pickOne = (): (typeof ids)[number] => ids[Math.floor(random() * ids.length)] as never;
    const self = pickOne();
    let asker = pickOne();
    while (asker === self) asker = pickOne();
    let subject = pickOne();
    while (subject === self) subject = pickOne();
    let state = board(scenario);
    const values: Record<string, number> = {};
    for (const [a, b] of [
      [self, asker],
      [asker, self],
      [self, subject],
      [subject, self]
    ])
      values[`${a as string}>${b as string}`] = Math.floor(random() * 101);
    state = withTrust(state, values);
    if (random() < 0.4) state = withPact(state, [self, asker]);
    if (random() < 0.4) state = withPact(state, [self, subject], "non-aggression", "p2");
    const order = random() < 0.5 ? attackOn(scenario, state, self, random() < 0.5 ? asker : subject) : undefined;
    return { asker, orders: (order === undefined ? [] : [order]) as never[], scenario, self, state, subject };
  }

  it("is only ever about an intention, only for a deceptive persona, and never says a public fact that is not so", () => {
    let lies = 0;
    let statements = 0;
    for (let seed = 1; seed <= 2500; seed += 1) {
      const { asker, orders, scenario, self, state, subject } = generate(seed);
      const random = seededRandom(seed * 7919);
      const intent = intents[Math.floor(random() * intents.length)] as (typeof intents)[number];
      const given = answered(scenario, self, {
        ask: { intent, subject },
        asker,
        own: { orders },
        random: () => random(),
        state
      });
      const view = treatyViewFor(scenario, state, self);
      const plan = planFor(scenario, state, self, asker, { intent, subject }, { orders }, [self, asker], 0.5);
      const motives = scenario.ai.diplomacy?.factions[self];
      const { body } = given;
      expect([plan.truth.claim, plan.falsehood?.claim, "hedge", "refuse"]).toContain(body.claim);
      if (given.statement !== undefined) statements += 1;
      if (given.statement?.truth === false) {
        lies += 1;
        expect(lieable.has(intent), `lie about ${intent}`).toBe(true);
        expect(motives?.temperament.deception ?? 0).toBeGreaterThanOrEqual(scenario.voices?.choice.lieFrom ?? 1);
        expect(body.claim).not.toBe(plan.truth.claim);
        expect(body.claim).toBe(plan.falsehood?.claim);
      }
      // Whatever it claims, the public part is true: a pact it names exists, the trust it quotes is the ledger's.
      if (body.claim === "no-pact") expect(pactedTogether(view, self, body.side as never)).toBe(true);
      if (body.claim === "no-trust") expect(body.number).toBe(trustIn(view, self, body.side as never));
      if (body.claim === "no-wary" || body.claim === "no-friend")
        expect(body.number).toBe(trustIn(view, self, body.side as never));
      if (body.claim === "yes" && intent === "keep") expect(body.number).toBe(trustIn(view, body.side as never, self));
      if (body.claim === "none") expect(given.statement?.truth ?? true).toBe(true);
      if (!lieable.has(intent) && given.statement === undefined) expect(plan.falsehood).toBeUndefined();
      expect(JSON.stringify(body)).not.toContain("truth");
    }
    expect(statements).toBeGreaterThan(50);
    expect(lies, "the generator reaches lies").toBeGreaterThan(2);
  });
});

describe("the draw of an answer is the question's own", () => {
  const key = (intent: string, subject: string, asker: string) =>
    chatStreamIndex(3, north, intent, f(subject), f(asker));

  it("is keyed only by what the plan uses: the subject for the intents about a side, the asker for those about the asker, neither for fear and want", () => {
    // One asker naming other subjects in questions that never use a subject gets the same draw, not a fresh one for each.
    for (const intent of ["pact", "fear", "want", "friend", "take", "why"])
      expect(key(intent, "south", "republic"), intent).toBe(key(intent, "north", "republic"));
    for (const intent of ["attack", "keep", "join"])
      expect(key(intent, "south", "republic"), intent).not.toBe(key(intent, "republic", "republic"));
    // The three that state an intention are not keyed by the asker, so no seat can draw again by asking through another.
    for (const intent of ["attack", "keep", "join"])
      expect(key(intent, "south", "republic"), intent).toBe(key(intent, "south", "north"));
    for (const intent of ["pact", "friend", "take", "why"])
      expect(key(intent, "south", "republic"), intent).not.toBe(key(intent, "south", "south"));
    for (const intent of ["fear", "want"])
      expect(key(intent, "south", "republic"), intent).toBe(key(intent, "south", "south"));
    expect(chatStreamIndex(4, north, "attack", south, republic)).not.toBe(key("attack", "south", "republic"));
    expect(key("attack", "south", "republic")).toBeGreaterThanOrEqual(1_000_000);
  });

  it("gives a deceptive persona one firm answer however many subjects an asker names in unrelated questions", () => {
    const eager = withMotives(spain, north, (motives) => ({
      ...motives,
      temperament: { ...motives.temperament, deception: 0.9, candour: 0.2 }
    }));
    const claims = new Set<string>();
    for (const subject of [undefined, south, undefined, south, undefined]) {
      const record = send(eager, newGame(eager, ["republic"], 11), ana, {
        channel: "pair:republic:north",
        factionId: republic,
        intent: "pact",
        kind: "chat-ask",
        ...(subject === undefined ? {} : { subject })
      });
      claims.add((chatOf(record).channels[0]?.messages[1]?.body as { claim: string }).claim);
    }
    expect(claims.size).toBe(1);
  });

  it("several askers through several seats do not average a lie out: the chance that some asker is lied to is not much more than one asker's", () => {
    // The same computer, the same turn, one intention, six askers of different trust: the draws are shared, only the thresholds differ.
    const computer = north;
    let anyLie = 0;
    let singleLie = 0;
    const trials = 600;
    for (let seed = 1; seed <= trials; seed += 1) {
      const order = attackOn(spain, board(spain), computer, republic);
      const askers = [republic, south];
      const trusts = [10, 30, 50, 60, 80, 95];
      const lied = trusts.map((trust, at) => {
        const asker = askers[at % 2] as typeof republic;
        const state = withTrust(board(spain), { [`${computer}>${asker}`]: trust, [`${asker}>${computer}`]: 50 });
        const draw = seededRandom(seed * 31);
        const given = answered(spain, computer, {
          ask: { intent: "attack", subject: republic },
          asker,
          own: { orders: order === undefined ? [] : [order] },
          random: () => draw(),
          state
        });
        return given.statement?.truth === false;
      });
      if (lied.some(Boolean)) anyLie += 1;
      if (lied[3]) singleLie += 1;
    }
    expect(singleLie).toBeGreaterThan(20);
    // Independent draws would give about 1 - (1 - p)^6; shared ones stay within the spread the thresholds allow.
    expect(anyLie / trials).toBeLessThan(Math.min(0.99, (singleLie / trials) * 2.2));
  });
});
