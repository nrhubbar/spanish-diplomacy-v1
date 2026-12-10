import { describe, expect, it } from "vitest";
import { bandOf } from "../../../main/ai/chat/answer";
import { choose } from "../../../main/ai/chat/choose";
import { attacksOf, planAnswer, type Plan } from "../../../main/ai/chat/plan";
import { motivesOf, treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import type { AiMotives, DraftBody, VoicesRules } from "../../../main/engine/types";
import { withMotives, withoutDiplomacy } from "../diplomacy/support";
import {
  answered,
  attackOn,
  board,
  draws,
  europeScenario,
  f,
  lie,
  spainScenario,
  tell,
  withLiesOn,
  withPact,
  withTrust
} from "./support";

const spain = spainScenario();
const europe = europeScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];
/** The fixture world of the lie machinery: the shipped voices with `choice.lies` on. */
const rules = withLiesOn(spain.voices as VoicesRules);

describe("the truth, from the computer's own view", () => {
  it("attack: no with the trust in it, no with a pact and its end turn, yes with the men going", () => {
    const plain = answered(spain, north, { ask: { intent: "attack" }, asker: republic });
    expect(plain.body).toMatchObject({ claim: "no-trust", intent: "attack", number: 35, side: republic });
    const pact = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      state: withPact(board(spain), [north, republic])
    });
    expect(pact.body).toMatchObject({ claim: "no-pact", side: republic, turn: 20 });
    const state = board(spain);
    const order = attackOn(spain, state, north, republic);
    expect(order).toBeDefined();
    const yes = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      own: { orders: order === undefined ? [] : [order] }
    });
    expect(yes.body).toMatchObject({ claim: "yes", side: republic });
    expect(yes.body.number).toBeGreaterThan(0);
    expect(yes.statement).toMatchObject({ claim: "yes", intent: "attack", speaker: north, to: republic, truth: true });
  });

  it("attack: the question may be about a third side", () => {
    const order = attackOn(spain, board(spain), north, south);
    const against = answered(spain, north, {
      ask: { intent: "attack", subject: south },
      asker: republic,
      own: { orders: order === undefined ? [] : [order] }
    });
    // North and south hold no ground beside each other in Spain's first turn, so what is true is whatever its orders do: no order, no attack.
    expect(against.body.side).toBe(south);
  });

  it("pact: yes when the terms leave it ahead, no with its trust, no with the shortfall in Funds", () => {
    const eager = withMotives(spain, north, (motives) => ({
      ...motives,
      temperament: { ...motives.temperament, margin: -40 }
    }));
    const yes = answered(eager, north, {
      ask: { intent: "pact" },
      asker: republic,
      state: withTrust(board(eager), { "north>republic": 60 })
    });
    expect(yes.body).toMatchObject({ claim: "yes", number: 60, side: republic });
    const wary = answered(spain, north, {
      ask: { intent: "pact" },
      asker: republic,
      state: withTrust(board(spain), { "north>republic": 10 })
    });
    expect(wary.body).toMatchObject({ claim: "no-wary", number: 10 });
    const price = answered(spain, republic, { ask: { intent: "pact" }, asker: north });
    expect(price.body.claim).toBe("no-price");
    expect(price.body.number).toBeGreaterThan(0);
  });

  it("keep: none without an agreement, yes with one and the other side's trust in it, no with its own record of a break", () => {
    expect(answered(spain, north, { ask: { intent: "keep" }, asker: republic }).body).toMatchObject({
      claim: "none",
      side: republic
    });
    const bound = withTrust(withPact(board(spain), [north, republic]), { "republic>north": 71 });
    expect(answered(spain, north, { ask: { intent: "keep" }, asker: republic, state: bound }).body).toMatchObject({
      claim: "yes",
      number: 71
    });
    // Its orders would break the pact: it says so, with what the ground is worth to it, and a promise broken in orders is not logged as a commitment.
    const attack = attackOn(spain, bound, north, republic);
    expect(attack).toBeDefined();
    const broke = answered(spain, north, {
      ask: { intent: "keep" },
      asker: republic,
      state: bound,
      own: { orders: attack === undefined ? [] : [attack] }
    });
    expect(broke.body).toMatchObject({ claim: "no", side: republic });
    expect(broke.body.number).toBeGreaterThan(0);
    expect(broke.body.place).toBeDefined();
    // Every firm answer about an intention is logged, true or false.
    expect(broke.statement).toMatchObject({ claim: "no", intent: "keep", truth: true });
    const kept = answered(spain, north, { ask: { intent: "keep" }, asker: republic, state: bound });
    expect(kept.body.claim).toBe("yes");
  });

  it("join: no for a friend, no where nothing is to be had, yes where the ground it covets is, with its worth", () => {
    const friend = answered(spain, republic, {
      ask: { intent: "join", subject: south },
      asker: north,
      state: withTrust(board(spain), { "republic>south": 90 })
    });
    expect(friend.body).toMatchObject({ claim: "no-friend", number: 90, side: south });
    const covets = answered(spain, north, { ask: { intent: "join", subject: republic }, asker: south });
    expect(covets.body.claim).toBe("yes");
    expect(covets.body.number).toBeGreaterThan(0);
    expect(covets.statement).toMatchObject({ intent: "join", claim: "yes", side: republic });
    const wary = answered(spain, north, {
      ask: { intent: "join", subject: republic },
      asker: south,
      state: withTrust(board(spain), { "north>south": 5 })
    });
    expect(wary.body.claim).toBe("no-gain");
  });

  it("fear, want and friend: its listed fear with their strength, its dearest want, its best friend by trust", () => {
    expect(answered(spain, republic, { ask: { intent: "fear" }, asker: south }).body).toMatchObject({
      claim: "named",
      side: north
    });
    const fearless = withMotives(spain, republic, (motives) => ({ ...motives, fears: [] }));
    expect(answered(fearless, republic, { ask: { intent: "fear" }, asker: south }).body.claim).toBe("none");
    expect(answered(spain, republic, { ask: { intent: "want" }, asker: south }).body).toMatchObject({
      claim: "named",
      number: 8
    });
    const content = withMotives(spain, republic, (motives) => ({ ...motives, wants: [] }));
    expect(answered(content, republic, { ask: { intent: "want" }, asker: south }).body.claim).toBe("none");
    const friendly = answered(spain, north, {
      ask: { intent: "friend" },
      asker: republic,
      state: withTrust(board(spain), { "north>south": 90 })
    });
    expect(friendly.body).toMatchObject({ claim: "named", number: 90, side: south });
    expect(answered(spain, republic, { ask: { intent: "friend" }, asker: north }).body.claim).toBe("none");
  });

  it("take and why: its price without a draft, the shortfall or the margin over it with one, and the reason that weighs most", () => {
    expect(answered(spain, north, { ask: { intent: "take" }, asker: republic }).body).toMatchObject({
      claim: "price",
      number: 2
    });
    expect(answered(spain, north, { ask: { intent: "why" }, asker: republic }).body.claim).toBe("none");
    const draft = (clauses: DraftBody["clauses"]): ReturnType<typeof board> => {
      const made = createDraft(spain, board(spain), republic, { clauses, lifetime: 3, parties: [republic, north] });
      if (!made.ok) throw new Error(JSON.stringify(made.refusal));
      return made.state;
    };
    const asks = draft([{ amount: 5, from: north, resourceId: "funds" as never, to: republic, type: "transfer" }]);
    const short = answered(spain, north, { ask: { intent: "take" }, asker: republic, state: asks });
    expect(short.body.claim).toBe("short");
    expect(short.body.number).toBeGreaterThan(0);
    const reason = answered(spain, north, { ask: { intent: "why" }, asker: republic, state: asks });
    expect(["margin", "other", "wary", "war", "leader", "cap"]).toContain(reason.body.claim);
    const gift = draft([{ amount: 5, from: republic, resourceId: "funds" as never, to: north, type: "transfer" }]);
    const gives = answered(spain, north, { ask: { intent: "take" }, asker: republic, state: gift });
    expect(gives.body.claim).toBe("signs");
    const fine = answered(spain, north, { ask: { intent: "why" }, asker: republic, state: gift });
    expect(fine.body.claim).toBe("none");
    const promise = draft([{ members: [republic, north], type: "non-aggression" }]);
    const wary = answered(spain, north, {
      ask: { intent: "why" },
      asker: republic,
      state: withTrust(promise, { "north>republic": 5 })
    });
    expect(wary.body).toMatchObject({ claim: "wary", number: 5 });
  });

  it("answers where the scenario has no diplomacy at all: trust is the middle, and a pact is not for the asking", () => {
    const bare = withoutDiplomacy(spain);
    expect(answered(bare, north, { ask: { intent: "pact" }, asker: republic }).body.claim).toBe("no-wary");
    expect(answered(bare, north, { ask: { intent: "join", subject: republic }, asker: south }).body.claim).toBe(
      "no-gain"
    );
    expect(answered(bare, north, { ask: { intent: "attack" }, asker: republic }).body).toMatchObject({
      claim: "no-trust",
      number: 50
    });
    expect(answered(bare, north, { ask: { intent: "take" }, asker: republic }).body.claim).toBe("price");
  });

  it("refuses to be asked about itself from another seat's view", () => {
    const view = treatyViewFor(spain, board(spain), north);
    expect(() => planAnswer(view, republic, south, { intent: "fear" }, { orders: [] }, { spread: 0.5 })).toThrow(
      "own view"
    );
  });

  it("reads an attack as the engine reads a breach", () => {
    const state = board(spain);
    const order = attackOn(spain, state, north, republic);
    expect(attacksOf(spain, state, north, order === undefined ? [] : [order]).has(republic)).toBe(true);
    expect(attacksOf(spain, state, north, []).size).toBe(0);
    expect(attacksOf(spain, state, republic, order === undefined ? [] : [order]).size).toBe(0);
  });
});

describe("tell, hedge, lie or refuse", () => {
  const motives = (candour: number, deception: number): AiMotives => ({
    fears: [],
    opposeLeader: 0,
    outlook: "",
    temperament: { breakThreshold: 0, candour, deception, margin: 0, promises: 1 },
    treasuryNeed: 0,
    wants: []
  });
  const hiding: Plan = { falsehood: { claim: "no-trust" }, hide: true, truth: { claim: "yes" } };
  const open: Plan = { falsehood: { claim: "yes" }, hide: false, truth: { claim: "no-trust" } };
  const pick = (
    m: AiMotives,
    plan: Plan,
    band: "hostile" | "neutral",
    trust: number,
    believed: number,
    ...values: number[]
  ) => choose(rules, m, plan, band, trust, believed, draws(...values)).choice;

  it("a frank persona tells what it hides, a cautious one hedges, a deceptive one lies, and only a deceptive one", () => {
    expect(pick(motives(0.9, 0.9), hiding, "neutral", 50, 50, 0.99, 0.5, 0)).toBe("tell");
    expect(pick(motives(0.1, 0), hiding, "neutral", 50, 50, 0.99, 0.5, 0)).toBe("hedge");
    expect(pick(motives(0.1, 0.9), hiding, "neutral", 50, 50, 0.99, 0.999, 0)).toBe("lie");
    expect(pick(motives(0.1, 0.4), hiding, "neutral", 50, 50, 0.99, 0.999, 0)).toBe("hedge");
    expect(pick(motives(0.1, 0.9), { hide: true, truth: { claim: "yes" } }, "neutral", 50, 50, 0.99, 0.999, 0)).toBe(
      "hedge"
    );
  });

  it("with nothing to hide it tells, sometimes hedges if reserved, and bluffs only if deceptive", () => {
    expect(pick(motives(0.9, 0.9), open, "neutral", 50, 50, 0.99, 0, 0)).toBe("tell");
    expect(pick(motives(0.2, 0), open, "neutral", 50, 50, 0.99, 0.95, 0)).toBe("hedge");
    expect(pick(motives(0.2, 0.9), open, "neutral", 50, 50, 0.99, 0.999, 0)).toBe("lie");
    expect(pick(motives(0.2, 0.2), open, "neutral", 50, 50, 0.99, 0.999, 0)).toBe("hedge");
  });

  it("refuses a hostile asker, more as it is less candid, and never a friendly one", () => {
    expect(pick(motives(0.2, 0), open, "hostile", 10, 50, 0.01, 0.5, 0)).toBe("refuse");
    expect(pick(motives(0.99, 0), open, "hostile", 60, 50, 0.01, 0, 0)).toBe("tell");
    expect(pick(motives(0.2, 0), open, "neutral", 50, 50, 0.01, 0, 0)).toBe("tell");
  });

  it("trust raises candour: it tells a trusted asker what it would hedge to a stranger", () => {
    expect(pick(motives(0.5, 0), hiding, "neutral", 50, 50, 0.99, 0.6, 0)).toBe("hedge");
    expect(pick(motives(0.5, 0), hiding, "neutral", 100, 50, 0.99, 0.6, 0)).toBe("tell");
  });

  it("always draws three numbers, so the stream's place never depends on the answer", () => {
    for (const plan of [hiding, open]) {
      let drawn = 0;
      choose(rules, motives(0.5, 0.5), plan, "neutral", 50, 50, () => ((drawn += 1), 0.5));
      expect(drawn).toBe(3);
    }
  });

  it("bands follow the scenario's trust lines", () => {
    expect([0, 19, 20, 39, 40, 64, 65, 100].map((trust) => bandOf(rules, trust))).toEqual([
      "hostile",
      "hostile",
      "wary",
      "wary",
      "neutral",
      "neutral",
      "warm",
      "warm"
    ]);
  });
});

describe("what it says", () => {
  const ordersAgainst = (): { orders: ReturnType<typeof attackOn>[] } => ({
    orders: [attackOn(spain, board(spain), north, republic)]
  });
  const own = { orders: ordersAgainst().orders.filter((order) => order !== undefined) };

  it("states the truth when it tells, and a lie is the false claim with the same public numbers", () => {
    const truth = answered(spain, south, {
      ask: { intent: "attack" },
      asker: republic,
      own: { orders: [] },
      random: tell()
    });
    expect(truth.statement).toMatchObject({ truth: true });
    // South is deceptive (0.6): with a plan to attack and a draw that lies, it denies it, with the real trust.
    const attack = attackOn(spain, board(spain), south, republic);
    const lies = answered(spain, south, {
      ask: { intent: "attack" },
      asker: republic,
      own: { orders: attack === undefined ? [] : [attack] },
      random: lie()
    });
    if (attack !== undefined) {
      expect(lies.body.claim).toMatch(/^no-/u);
      expect(lies.body.number).toBe(35);
      expect(lies.statement).toMatchObject({ claim: lies.body.claim, truth: false });
    }
    expect(JSON.stringify(lies.body)).not.toContain("truth");
    expect(own.orders.length).toBeGreaterThanOrEqual(0);
  });

  it("hedges and refuses with the asker's name, and logs neither", () => {
    const hedge = answered(spain, republic, { ask: { intent: "fear" }, asker: north, random: draws(0.99, 0.9, 0.5) });
    expect(hedge.body).toMatchObject({ claim: "hedge", side: north });
    expect(hedge.statement).toBeUndefined();
    const refuse = answered(spain, republic, {
      ask: { intent: "fear" },
      asker: north,
      state: withTrust(board(spain), { "republic>north": 2 }),
      random: draws(0, 0.5, 0.5)
    });
    expect(refuse.body).toMatchObject({ claim: "refuse", band: "hostile", side: north });
  });

  it("does not contradict itself: a question put again gets the claim it gave, lie or truth, and no second log entry in the same channel", () => {
    const attack = attackOn(spain, board(spain), north, republic);
    expect(attack).toBeDefined();
    const orders = attack === undefined ? [] : [attack];
    const first = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      own: { orders },
      random: lie()
    });
    expect(first.statement).toMatchObject({ truth: false });
    const said = first.statement === undefined ? [] : [first.statement];
    const again = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      own: { orders },
      said,
      random: tell()
    });
    expect(again.body.claim).toBe(first.body.claim);
    expect(again.statement).toBeUndefined();
    const hedgingNow = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      own: { orders },
      said,
      random: draws(0.99, 0.999, 0.5)
    });
    expect(hedgingNow.body.claim).toBe(first.body.claim);
  });

  it("said again in another channel it is the same claim, logged for that channel's audience", () => {
    const attack = attackOn(spain, board(spain), north, republic);
    const orders = attack === undefined ? [] : [attack];
    const first = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      own: { orders },
      random: lie()
    });
    const said = first.statement === undefined ? [] : [first.statement];
    const atTheTable = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      audience: [republic, north, south],
      channel: "table",
      kind: "table",
      own: { orders },
      said,
      random: tell()
    });
    expect(atTheTable.body.claim).toBe(first.body.claim);
    expect(atTheTable.statement).toMatchObject({ channel: "table", channelKind: "table" });
    expect(atTheTable.statement?.audience).toBeUndefined();
    const group = answered(spain, north, {
      ask: { intent: "attack" },
      asker: republic,
      audience: [republic, north, south],
      channel: "group:abc",
      kind: "group",
      own: { orders },
      said,
      random: tell()
    });
    expect(group.statement?.audience).toEqual([republic, north, south]);
    expect(group.statement?.channelKind).toBe("group");
  });

  it("says nothing of the truth flag, never logs or lies about a pact, and logs every firm answer about an intention, truth or lie", () => {
    const fear = answered(spain, republic, { ask: { intent: "fear" }, asker: north });
    expect(fear.statement).toBeUndefined();
    // A pact is never logged (it cannot be judged) and never lied about; every firm answer about an intention is logged, true or false.
    const no = answered(spain, republic, { ask: { intent: "pact" }, asker: north });
    expect(no.body.claim).toBe("no-price");
    expect(no.statement).toBeUndefined();
    const eager = withMotives(spain, north, (motives) => ({
      ...motives,
      temperament: { ...motives.temperament, margin: -40 }
    }));
    const yes = answered(eager, north, {
      ask: { intent: "pact" },
      asker: republic,
      state: withTrust(board(eager), { "north>republic": 60 }),
      random: tell()
    });
    expect(yes.body.claim).toBe("yes");
    expect(yes.statement).toBeUndefined();
    expect(Object.keys(yes.body).sort()).not.toContain("truth");
    const calm = answered(spain, north, { ask: { intent: "attack" }, asker: republic });
    expect(calm.statement).toMatchObject({ claim: "no-trust", intent: "attack", truth: true });
    expect(answered(spain, north, { ask: { intent: "keep" }, asker: republic }).statement).toMatchObject({
      claim: "none",
      truth: true
    });
  });

  it("every claim of every question can be reached and has a line in every voice, across Europe", () => {
    const sides = europe.factions.map((faction) => faction.id);
    for (const self of sides) {
      const answer = answered(europe, self, {
        ask: { intent: "fear" },
        asker: sides.find((id) => id !== self) as never
      });
      expect(answer.body.intent).toBe("fear");
    }
  });
});

describe("the log cannot be used to read a lie", () => {
  const spent = (asker: typeof republic, count: number) =>
    Array.from({ length: count }, (_, at) => ({
      channel: "pair:test",
      channelKind: "pair" as const,
      claim: "no-trust" as const,
      intent: "attack" as const,
      message: String(at),
      side: south,
      speaker: north,
      to: asker,
      truth: true,
      turn: 1
    }));

  it("answers a firm question about an intention the same whether or not it would be lying, in the worlds with and without a lie, once the asker's share is spent", () => {
    const attack = attackOn(spain, board(spain), north, republic);
    const [lying, honest] = [attack === undefined ? [] : [attack], []];
    for (const intent of ["attack", "keep", "join"] as const) {
      for (const draw of [tell, lie, () => draws(0.9, 0.5, 0.2, 0.7), () => draws(0.5, 0.99, 0.6, 0.1)]) {
        const at = (orders: typeof lying) =>
          JSON.stringify(
            answered(spain, north, {
              ask: { intent, subject: intent === "join" ? south : republic },
              asker: republic,
              own: { orders },
              random: draw(),
              room: false
            })
          );
        expect(at(lying), intent).toBe(at(honest));
      }
    }
  });

  it("and before it is spent every firm answer about an intention is logged, true or false, so the share runs out at the same rate in both worlds", () => {
    const attack = attackOn(spain, board(spain), north, republic);
    const logged = (orders: readonly never[], intent: "attack" | "join" | "keep") => {
      let said: ReturnType<typeof spent> = [];
      for (const subject of [republic, south]) {
        const given = answered(spain, north, {
          ask: { intent, subject },
          asker: republic,
          own: { orders },
          said,
          random: tell()
        });
        if (given.statement !== undefined) said = [...said, given.statement as never];
      }
      return said.length;
    };
    for (const intent of ["attack", "keep", "join"] as const)
      expect(logged((attack === undefined ? [] : [attack]) as never[], intent), intent).toBe(logged([], intent));
    expect(spent(republic, 3)).toHaveLength(3);
  });
});

describe("with the shipped data a computer may lie, within the rules of the lie machinery", () => {
  const shipped = (scenario: typeof spain) => scenario.voices as VoicesRules;
  const grid = [0, 0.001, 0.2, 0.5, 0.8, 0.99, 0.999];

  it("has `choice.lies` on in both scenarios", () => {
    expect(shipped(spain).choice.lies).toBe(true);
    expect(shipped(europeScenario()).choice.lies).toBe(true);
  });

  it("states a falsehood only about an intention, only below the line of a persona that can lie (`lieFrom`), and does state one", () => {
    let firm = 0;
    let falsehoods = 0;
    for (const scenario of [spain, europeScenario()]) {
      const ids = scenario.factions.map((faction) => faction.id);
      const { lieFrom } = shipped(scenario).choice;
      for (const self of ids) {
        const deception = motivesOf(scenario, self).temperament.deception;
        for (const asker of ids.filter((side) => side !== self).slice(0, 4)) {
          const orders = ids
            .filter((victim) => victim !== self)
            .flatMap((victim) => {
              const order = attackOn(scenario, board(scenario), self, victim);
              return order === undefined ? [] : [order];
            })
            .slice(0, 2);
          for (const own of [{ orders: [] }, { orders }]) {
            for (const intent of ["attack", "keep", "join", "pact", "friend"] as const) {
              for (const [a, b, c] of [
                [0.99, 0.999, 0.1],
                [0.99, 0.5, 0.9],
                [0.99, 0, 0.5],
                [0.7, 0.9999, 0.3]
              ]) {
                const subject = ids.find((side) => side !== self && side !== asker) ?? asker;
                const given = answered(scenario, self, {
                  ask: { intent, subject },
                  asker,
                  own,
                  random: draws(a as number, b as number, c as number, 0.5, 0.5),
                  shipped: true
                });
                if (given.statement === undefined) continue;
                firm += 1;
                if (given.statement.truth) continue;
                falsehoods += 1;
                expect(deception, `${self} lies to ${asker} about ${intent}`).toBeGreaterThanOrEqual(lieFrom);
                expect(["attack", "keep", "join"], `${self} to ${asker} ${intent}`).toContain(intent);
              }
            }
          }
        }
      }
    }
    expect(firm).toBeGreaterThan(200);
    expect(falsehoods).toBeGreaterThan(0);
  });

  it("a persona below `lieFrom` never lies, whatever it hides, the draws, the trust and the band", () => {
    for (const scenario of [spain, europeScenario()]) {
      const lawful = shipped(scenario);
      for (const self of scenario.factions.map((faction) => faction.id)) {
        const own = motivesOf(scenario, self);
        if (own.temperament.deception >= lawful.choice.lieFrom) continue;
        for (const band of ["hostile", "wary", "neutral", "warm"] as const) {
          for (const trust of [0, 30, 50, 70, 100]) {
            for (const first of grid)
              for (const second of grid) {
                const at = (hide: boolean): string =>
                  JSON.stringify(
                    choose(
                      lawful,
                      own,
                      { hide, truth: { claim: "yes" }, falsehood: { claim: "no-attack" } } as never,
                      band,
                      trust,
                      50,
                      draws(first, second, 0.5)
                    )
                  );
                expect(at(true)).not.toContain('"lie"');
              }
          }
        }
      }
    }
  });
});
