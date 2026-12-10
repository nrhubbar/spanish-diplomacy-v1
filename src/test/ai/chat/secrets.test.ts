import { beforeAll, describe, expect, it } from "vitest";
import { bandOf } from "../../../main/ai/chat/answer";
import { joinGain, reaches, type Plan } from "../../../main/ai/chat/plan";
import { bordering, holderOfTerritory, treatyViewFor, trustIn } from "../../../main/ai/diplomacy/facts";
import { neighborsOf } from "../../../main/engine/lookup";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { seededRandom } from "../../../main/engine/random";
import {
  chatIntents,
  type FactionId,
  type GameState,
  type Order,
  type Scenario,
  type VoicesRules
} from "../../../main/engine/types";
import {
  answered,
  attackOn,
  board,
  draws,
  europeScenario,
  f,
  lie,
  planFor,
  spainScenario,
  tell,
  withTrust
} from "./support";

const spain = spainScenario();
const europe = europeScenario();

/** A pact, and the treaty that made it, between sides: secret or not. */
function pactBetween(state: GameState, members: readonly FactionId[], secret: boolean, id = "s1"): GameState {
  const diplomacy = state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
  const clause = { members, ...(secret ? { secret: true as const } : {}), type: "non-aggression" as const };
  return {
    ...state,
    diplomacy: {
      ...diplomacy,
      pacts: [
        ...(diplomacy.pacts ?? []),
        {
          endTurn: 9,
          id,
          members,
          ...(secret ? { secret: true as const } : {}),
          signedTurn: 0,
          treatyId: `${id}-t`,
          type: "non-aggression" as const
        }
      ],
      treaties: [
        ...diplomacy.treaties,
        {
          author: members[0] as FactionId,
          clauses: [clause],
          endTurn: 9,
          id: `${id}-t`,
          parties: members,
          signedTurn: 0
        }
      ]
    }
  };
}

/** A treaty between two sides with these clauses (and no pact). */
function treatyWith(
  state: GameState,
  members: readonly FactionId[],
  clauses: readonly object[],
  id: string
): GameState {
  const diplomacy = state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
  return {
    ...state,
    diplomacy: {
      ...diplomacy,
      treaties: [
        ...diplomacy.treaties,
        { author: members[0] as FactionId, clauses: clauses as never, endTurn: 9, id, parties: members, signedTurn: 0 }
      ]
    }
  };
}

const funds = "funds" as never;
const gift = (from: FactionId, to: FactionId, secret: boolean): object => ({
  amount: 1,
  from,
  resourceId: funds,
  ...(secret ? { secret: true } : {}),
  to,
  type: "transfer"
});

/** A draft between two sides that only they can read. */
function privateDraft(scenario: Scenario, state: GameState, author: FactionId, other: FactionId): GameState {
  const made = createDraft(scenario, state, author, {
    clauses: [{ amount: 3, from: other, resourceId: funds, to: author, type: "transfer" }],
    lifetime: 3,
    parties: [author, other]
  });
  return made.ok ? made.state : state;
}

interface View {
  readonly asker: FactionId;
  readonly other: FactionId;
  readonly scenario: Scenario;
  readonly self: FactionId;
  readonly state: GameState;
  readonly third: FactionId;
}

/** Generated views: a computer, an asker and two others, trust at random. */
function views(scenario: Scenario, count: number, seedBase: number): View[] {
  const sides = scenario.factions.map((faction) => faction.id);
  return Array.from({ length: count }, (_, at) => {
    const random = seededRandom(seedBase + at);
    const pick = (left: readonly FactionId[]): FactionId =>
      sides.filter((side) => !left.includes(side))[Math.floor(random() * (sides.length - left.length))] as FactionId;
    const self = pick([]);
    const asker = pick([self]);
    const third = pick([self, asker]);
    const other = sides.length > 3 ? pick([self, asker, third]) : asker;
    const values: Record<string, number> = {};
    for (const side of sides) if (side !== self) values[`${self}>${side}`] = 2 + Math.floor(random() * 99);
    return { asker, other, scenario, self, state: withTrust(board(scenario), values), third };
  });
}

type Channel = { readonly audience: readonly FactionId[]; readonly kind: "group" | "pair" | "table" };

const channelsOf = (view: View): Channel[] => {
  const sides = view.scenario.factions.map((faction) => faction.id);
  return [
    { audience: sides, kind: "table" },
    { audience: [view.self, view.asker], kind: "pair" },
    {
      audience: view.scenario.factions.length > 3 ? [view.self, view.asker, view.other] : [view.self, view.asker],
      kind: "group"
    }
  ];
};

/** Every answer of a computer to every question, about every subject, in a channel, with draws that tell, that lie and that sit between. */
function allAnswers(
  view: View,
  state: GameState,
  channel: Channel,
  orders: readonly Order[],
  intents: readonly (typeof chatIntents)[number][] = chatIntents
): string[] {
  return intents.flatMap((intent) =>
    [view.asker, view.third, view.other].flatMap((subject) =>
      [tell, lie, () => draws(0.99, 0.6, 0.3, 0.8), () => draws(0.5, 0.3, 0.9, 0.1)].map((draw) =>
        JSON.stringify(
          answered(view.scenario, view.self, {
            ask: { intent, subject },
            asker: view.asker,
            audience: channel.audience,
            kind: channel.kind,
            own: { orders },
            random: draw(),
            state
          }).body
        )
      )
    )
  );
}

describe("secrets cannot get into an answer: it is planned from the channel's view", () => {
  /** What is added in the world with the secret: each makes a state with the thing, from the one without. */
  const secrets: readonly [string, (view: View) => { readonly plain: GameState; readonly secret: GameState }][] = [
    [
      "a secret pact",
      (view) => ({ plain: view.state, secret: pactBetween(view.state, [view.self, view.third], true) })
    ],
    [
      "a treaty of secret clauses alone",
      (view) => ({
        plain: view.state,
        secret: treatyWith(view.state, [view.self, view.third], [gift(view.self, view.third, true)], "t1")
      })
    ],
    [
      "a secret clause in an otherwise public treaty",
      (view) => ({
        plain: treatyWith(view.state, [view.self, view.third], [gift(view.self, view.third, false)], "t2"),
        secret: treatyWith(
          view.state,
          [view.self, view.third],
          [
            gift(view.self, view.third, false),
            gift(view.third, view.self, true),
            {
              from: view.third,
              secret: true,
              territoryIds: [Object.keys(view.state.control)[0]],
              to: view.self,
              type: "passage"
            }
          ],
          "t2"
        )
      })
    ],
    [
      "a private draft",
      (view) => ({ plain: view.state, secret: privateDraft(view.scenario, view.state, view.third, view.self) })
    ]
  ];

  it.each([
    ["Spain", spain, 1000],
    ["Europe", europe, 5000]
  ] as const)(
    "%s: over 300 generated views, every answer to every question about every subject, in the table, a pair and a group, with several draws, is byte for byte the same with and without any secret thing",
    (_name, scenario, seed) => {
      for (const view of views(scenario, 300, seed)) {
        for (const channel of channelsOf(view)) {
          for (const [label, make] of secrets) {
            const { plain, secret } = make(view);
            // A pair that is party to what is secret may read it: here the secret is between the computer and a third side, so no channel of the asker's may.
            expect(allAnswers(view, secret, channel, []), `${view.self} ${label} (${channel.kind})`).toEqual(
              allAnswers(view, plain, channel, [])
            );
          }
        }
      }
    },
    280_000
  );

  it.each([
    ["Spain", spain, 2000],
    ["Europe", europe, 6000]
  ] as const)(
    "%s: a secret passage breach of the computer's own orders, and a secret clause its orders would break, change nothing it says in any channel but a pair that is party to it",
    (_name, scenario, seed) => {
      let reached = 0;
      for (const view of views(scenario, 300, seed)) {
        const attack = attackOn(scenario, view.state, view.self, view.third);
        if (attack === undefined) continue;
        reached += 1;
        const clause = { from: view.third, secret: true, territoryIds: [attack.to], to: view.self, type: "passage" };
        const secret = treatyWith(
          pactBetween(view.state, [view.self, view.third], true),
          [view.self, view.third],
          [clause],
          "t3"
        );
        for (const channel of channelsOf(view))
          expect(allAnswers(view, secret, channel, [attack]), `${view.self} ${channel.kind}`).toEqual(
            allAnswers(view, view.state, channel, [attack])
          );
      }
      expect(reached, "views where the computer has an attack to make").toBeGreaterThan(10);
    }
  );

  it.each([
    ["Spain", spain, 3000],
    ["Europe", europe, 7000]
  ] as const)(
    "%s: its own secret orders move no answer but the three about an intention (attack, keep, join)",
    (_name, scenario, seed) => {
      const quiet = chatIntents.filter((intent) => !["attack", "keep", "join"].includes(intent));
      let reached = 0;
      for (const view of views(scenario, 300, seed)) {
        const order =
          attackOn(scenario, view.state, view.self, view.third) ??
          attackOn(scenario, view.state, view.self, view.other);
        if (order === undefined) continue;
        reached += 1;
        for (const channel of channelsOf(view))
          expect(allAnswers(view, view.state, channel, [order], quiet), `${view.self} ${channel.kind}`).toEqual(
            allAnswers(view, view.state, channel, [], quiet)
          );
      }
      expect(reached).toBeGreaterThan(10);
    }
  );

  it("a pair channel whose two members are both party to an agreement uses it, and a public one is used by every channel", () => {
    const view = views(spain, 1, 3)[0] as View;
    const ask = { intent: "attack" as const, subject: view.third };
    const claim = (state: GameState, audience: readonly FactionId[], kind: "pair" | "table") =>
      answered(spain, view.self, { ask, asker: view.third, audience, kind, random: tell(), state }).body.claim;
    const sides = spain.factions.map((faction) => faction.id);
    expect(claim(pactBetween(view.state, [view.self, view.third], true), [view.self, view.third], "pair")).toBe(
      "no-pact"
    );
    expect(claim(pactBetween(view.state, [view.self, view.third], true), sides, "table")).toBe("no-trust");
    expect(claim(pactBetween(view.state, [view.self, view.third], false), sides, "table")).toBe("no-pact");
  });

  it("a treaty with one secret clause shows its public clauses to every channel and never the secret one: its public breach is still told, and 'keep' still says yes", () => {
    const view = views(spain, 1, 4)[0] as View;
    const open = treatyWith(view.state, [view.self, view.third], [gift(view.self, view.third, false)], "t4");
    const mixed = treatyWith(
      view.state,
      [view.self, view.third],
      [gift(view.self, view.third, false), gift(view.third, view.self, true)],
      "t4"
    );
    const sides = spain.factions.map((faction) => faction.id);
    const keep = (state: GameState) =>
      JSON.stringify(
        answered(spain, view.self, {
          ask: { intent: "keep", subject: view.third },
          asker: view.asker,
          audience: sides,
          kind: "table",
          random: tell(),
          state
        }).body
      );
    expect(keep(mixed)).toBe(keep(open));
    expect(JSON.parse(keep(mixed)).claim).toBe("yes");
  });

  it("a private draft is spoken of only to its parties, and to anyone else it is as if there were none", () => {
    const draft = privateDraft(spain, board(spain), f("republic"), f("north"));
    const [republic, north, south] = [f("republic"), f("north"), f("south")];
    for (const intent of ["why", "take"] as const) {
      const at = (state: GameState, audience: readonly FactionId[], kind: "pair" | "table") =>
        JSON.stringify(
          answered(spain, north, { ask: { intent }, asker: republic, audience, kind, random: tell(), state }).body
        );
      expect(at(draft, [republic, north, south], "table")).toBe(at(board(spain), [republic, north, south], "table"));
      expect(at(draft, [republic, north], "pair")).not.toBe(at(board(spain), [republic, north], "pair"));
    }
  });
});

describe("what a lie looks like in the stored codes, and what the adversary can read of it", () => {
  interface Sample {
    /** The band of the computer's trust in the ASKER (the reply's own band, stored in the clear). */
    readonly asker: string;
    readonly band: string;
    readonly bin: string;
    /** Whether the claimed number is more than the strength it has in or beside the side's ground. */
    readonly force: string;
    /** Whether the public gain of joining against the side is above zero. */
    readonly gain: string;
    /** Whether the number is the public gain of joining against the side, rounded. */
    readonly exact: string;
    /** Whether the public wants and fears of the computer name the side at all. */
    readonly interest: string;
    readonly place: string;
    readonly reach: string;
    /** Who the statement is about. */
    readonly subject: string;
  }
  const ids = (scenario: Scenario): FactionId[] => scenario.factions.map((faction) => faction.id);
  const bins = (number: number): string =>
    number < 2 ? "1" : number < 5 ? "2-4" : number < 10 ? "5-9" : number < 20 ? "10-19" : "20+";

  /**
   * Plans over many generated views, the lie's spread drawn from a stream, a truth and a lie of one claim recorded with every
   * feature a player can read of it: whether the place it names is held by the side it names, the band of the public trust in
   * that side, whether the computer reaches or borders it, and the bin of the number.
   */
  function sample(seeds: number): { readonly lies: Map<string, Sample[]>; readonly truths: Map<string, Sample[]> } {
    const truths = new Map<string, Sample[]>();
    const lies = new Map<string, Sample[]>();
    for (let seed = 1; seed <= seeds; seed += 1) {
      const random = seededRandom(seed);
      const scenario = seed % 2 === 0 ? spain : europe;
      const rules = scenario.voices as VoicesRules;
      const sides = ids(scenario);
      const pick = (): FactionId => sides[Math.floor(random() * sides.length)] as FactionId;
      const self = pick();
      let asker = pick();
      while (asker === self) asker = pick();
      const values: Record<string, number> = {};
      for (const other of sides) if (other !== self) values[`${self}>${other}`] = 2 + Math.floor(random() * 99);
      const state = withTrust(board(scenario), values);
      if ((values[`${self}>${asker}`] as number) <= (scenario.diplomacy?.trust.wary ?? 0)) continue;
      const victims = sides.filter((side) => side !== self);
      const victim = victims[Math.floor(random() * victims.length)] as FactionId;
      const order = random() < 0.7 ? attackOn(scenario, state, self, victim) : undefined;
      const orders = order === undefined ? [] : [order];
      const view = treatyViewFor(scenario, state, self);
      const nearStrength = (side: FactionId): number => {
        const held = view.scenario.territories
          .map((territory) => territory.id)
          .filter((id) => holderOfTerritory(view, id) === side);
        const near = new Set<string>(
          held.flatMap((id) => [id, ...neighborsOf(view.scenario, id).map((neighbor) => neighbor.territoryId)])
        );
        return Object.values(view.state.units)
          .filter((unit) => unit.factionId === self && near.has(unit.territoryId))
          .reduce((sum, unit) => sum + unit.strength / 1000, 0);
      };
      const features = (statement: {
        readonly number?: number;
        readonly place?: string;
        readonly side?: FactionId;
      }): Sample => ({
        asker: bandOf(rules, trustIn(view, self, asker)),
        exact: statement.number === Math.round(joinGain(view, self, statement.side as FactionId).gain) ? "eq" : "ne",
        force: (statement.number ?? 0) > nearStrength(statement.side as FactionId) ? "over" : "under",
        gain: joinGain(view, self, statement.side as FactionId).gain > 0 ? "pos" : "nonpos",
        interest: joinGain(view, self, statement.side as FactionId).gain === 0 ? "none" : "some",
        subject: statement.side as string,
        band: bandOf(rules, trustIn(view, self, statement.side as FactionId)),
        bin: bins(statement.number ?? 0),
        place:
          statement.place === undefined
            ? "none"
            : holderOfTerritory(view, statement.place as never) === statement.side
              ? "held"
              : "not held",
        reach:
          reaches(view, self, statement.side as FactionId) || bordering(view, self, statement.side as FactionId)
            ? "near"
            : "far"
      });
      // Each view gives one truth and one lie of a claim, if it has both: so a view that has many sides to be lied about weighs no more than one that has few.
      const here = { lies: new Map<string, Sample[]>(), truths: new Map<string, Sample[]>() };
      const note = (into: Map<string, Sample[]>, key: string, statement: Parameters<typeof features>[0]): void => {
        into.set(key, [...(into.get(key) ?? []), features(statement)]);
      };
      const asked = [...victims].sort(() => random() - 0.5).slice(0, 6);
      for (const subject of asked) {
        for (const intent of ["attack", "join", "pact", "keep"] as const) {
          const plan: Plan = planFor(
            scenario,
            state,
            self,
            asker,
            { intent, subject },
            { orders },
            [self, asker],
            random()
          );
          note(here.truths, `${intent}/${plan.truth.claim}`, plan.truth);
          if (plan.falsehood !== undefined) note(here.lies, `${intent}/${plan.falsehood.claim}`, plan.falsehood);
        }
      }
      for (const [key, seen] of here.lies) {
        const [liesHere, truthsHere] = [seen, here.truths.get(key) ?? []];
        if (truthsHere.length === 0) continue;
        lies.set(key, [...(lies.get(key) ?? []), liesHere[Math.floor(random() * liesHere.length)] as Sample]);
        truths.set(key, [...(truths.get(key) ?? []), truthsHere[Math.floor(random() * truthsHere.length)] as Sample]);
      }
    }
    return { lies, truths };
  }

  /** The best a single feature can do telling a lie from a truth: balanced accuracy of the rule that names the likelier class of each value. 0.5 is a coin. */
  function accuracy(lies: readonly Sample[], truths: readonly Sample[], feature: keyof Sample): number {
    const values = new Set([...lies, ...truths].map((entry) => entry[feature]));
    let [liesRight, truthsRight] = [0, 0];
    for (const value of values) {
      const [l, t] = [
        lies.filter((entry) => entry[feature] === value).length / lies.length,
        truths.filter((entry) => entry[feature] === value).length / truths.length
      ];
      if (l > t) liesRight += l;
      else truthsRight += t;
    }
    return (liesRight + truthsRight) / 2;
  }

  const claims = ["attack/yes", "join/yes", "join/no-gain"];
  let data: ReturnType<typeof sample> = { lies: new Map(), truths: new Map() };
  beforeAll(() => {
    data = sample(9000);
  }, 280_000);
  const limit = 0.55;

  it("has enough of each to say anything", () => {
    for (const key of claims) {
      expect(data.truths.get(key)?.length ?? 0, `truths ${key}`).toBeGreaterThanOrEqual(100);
      expect(data.lies.get(key)?.length ?? 0, `lies ${key}`).toBeGreaterThanOrEqual(100);
    }
  });

  it.each(claims)(
    "no single public feature tells a lie of %s from a truth better than 55%: the place held, the trust in the side, its reach, the number",
    (key) => {
      // Reach is a necessary condition of a true attack, so a lie of it is asked to match it. A join has no such need (a side far off may be coveted, and the wants of a computer sit mostly on ground beside it), and a denial ("no gain") is only ever told of a side it has designs on: reach is inherent in those, and is not asked of them.
      for (const feature of (key === "attack/yes"
        ? ["place", "band", "reach", "bin"]
        : ["place", "band", "bin"]) as readonly (keyof Sample)[])
        expect(
          accuracy(data.lies.get(key) ?? [], data.truths.get(key) ?? [], feature),
          `${key} by ${feature}`
        ).toBeLessThanOrEqual(limit);
    }
  );

  it("the adversary can tell: each tell the review found is read by it at once when put back", () => {
    const lies = (key: string): Sample[] => data.lies.get(key) ?? [];
    const truths = (key: string): Sample[] => data.truths.get(key) ?? [];
    // A place the named side does not hold; a lie told against a side publicly trusted at the neutral band or more; one against a side out of reach; the whole army; numbers of 4 to 12.
    expect(
      accuracy(
        lies("join/yes").map((entry) => ({ ...entry, place: "not held" })),
        truths("join/yes"),
        "place"
      )
    ).toBeGreaterThan(limit);
    expect(
      accuracy(
        lies("join/yes").map((entry) => ({ ...entry, band: "warm" })),
        truths("join/yes"),
        "band"
      )
    ).toBeGreaterThan(limit);
    expect(
      accuracy(
        lies("attack/yes").map((entry) => ({ ...entry, reach: "far" })),
        truths("attack/yes"),
        "reach"
      )
    ).toBeGreaterThan(limit);
    expect(
      accuracy(
        lies("attack/yes").map((entry) => ({ ...entry, bin: "20+" })),
        truths("attack/yes"),
        "bin"
      )
    ).toBeGreaterThan(limit);
    expect(
      accuracy(
        lies("join/no-gain").map((entry, at) => ({ ...entry, bin: at % 2 === 0 ? "5-9" : "2-4" })),
        truths("join/no-gain"),
        "bin"
      )
    ).toBeGreaterThan(limit);
  });

  // The owner accepted that lies can be detected, so there is no gate on pairs of features: the single-feature test above is a guard against the crudest tells, and
  // the tests below prove what matters, that a lie reads only the channel view and leaks no secret.
  it("the measure has teeth: the reviewer's tells are read by it at once", () => {
    const [joins, truths] = [data.lies.get("join/yes") ?? [], data.truths.get("join/yes") ?? []];
    expect(accuracy(joins, truths, "gain")).toBeGreaterThan(limit);
    expect(
      accuracy(data.lies.get("join/no-gain") ?? [], data.truths.get("join/no-gain") ?? [], "exact")
    ).toBeGreaterThan(limit);
  });

  it("there is no lie about a pact at all: it cannot be judged, and it would lean on the public trust", () => {
    expect([...data.lies.keys()].filter((key) => key.startsWith("pact/"))).toEqual([]);
  });

  it("a lie of the three about an intention is only told of a side it could be against by what is public", () => {
    for (const seed of Array.from({ length: 300 }, (_, at) => at + 1)) {
      const random = seededRandom(seed * 17);
      const scenario = seed % 2 === 0 ? spain : europe;
      const sides = ids(scenario);
      const self = sides[Math.floor(random() * sides.length)] as FactionId;
      const asker = sides.find((side) => side !== self) as FactionId;
      const state = withTrust(
        board(scenario),
        Object.fromEntries(
          sides.filter((side) => side !== self).map((side) => [`${self}>${side}`, 25 + Math.floor(random() * 75)])
        )
      );
      const order = sides
        .map((side) => (side === self ? undefined : attackOn(scenario, state, self, side)))
        .find((found) => found !== undefined);
      const view = treatyViewFor(scenario, state, self);
      const rules = scenario.voices as VoicesRules;
      for (const subject of sides.filter((side) => side !== self)) {
        for (const intent of ["attack", "join"] as const) {
          const plan = planFor(
            scenario,
            state,
            self,
            asker,
            { intent, subject },
            { orders: order === undefined ? [] : [order] },
            [self, asker],
            random()
          );
          if (plan.falsehood?.claim !== "yes") continue;
          // What a true one needs: for an attack, armies or ground beside the side; for a join, a side that is not a friend by trust; and a side in reach either way.
          if (intent === "join")
            expect(trustIn(view, self, subject), `join yes against ${subject}`).toBeLessThan(rules.bands.neutral);
          if (intent === "attack")
            expect(
              reaches(view, self, subject) || bordering(view, self, subject),
              `attack yes against ${subject}`
            ).toBe(true);
          if (plan.falsehood.place !== undefined)
            expect(holderOfTerritory(view, plan.falsehood.place as never)).toBe(subject);
        }
      }
    }
  });

  it("is never told against a friend, a side out of reach or a side unlike the ones really attacked: each of those has no lie, and the computer hedges", () => {
    // A case: a computer that really attacks one side and has another within reach (by armies beside it or a common border).
    let found:
      { attacker: FactionId; orders: Order[]; scenario: Scenario; subject: FactionId; victim: FactionId } | undefined;
    for (const scenario of [spain, europe]) {
      const sides = scenario.factions.map((faction) => faction.id);
      for (const attacker of sides) {
        const view = treatyViewFor(scenario, board(scenario), attacker);
        for (const victim of sides) {
          const order = victim === attacker ? undefined : attackOn(scenario, board(scenario), attacker, victim);
          const subject = sides.find(
            (side) =>
              side !== attacker && side !== victim && (reaches(view, attacker, side) || bordering(view, attacker, side))
          );
          if (found === undefined && order !== undefined && subject !== undefined)
            found = { attacker, orders: [order], scenario, subject, victim };
        }
      }
    }
    expect(found, "a computer with an attack to make and another side in reach").toBeDefined();
    const { attacker, orders, scenario: world, subject, victim } = found as NonNullable<typeof found>;
    const asker = world.factions.map((faction) => faction.id).find((side) => side !== attacker) as FactionId;
    const plan = (trusts: Record<string, number>, intent: "attack" | "join", pact = false) => {
      let state = withTrust(board(world), trusts);
      if (pact) state = pactBetween(state, [attacker, subject], false, "friends");
      return planFor(world, state, attacker, asker, { intent, subject }, { orders }, [attacker, asker], 0.4);
    };
    const hostile = { [`${attacker}>${victim}`]: 10, [`${attacker}>${subject}`]: 12 };
    // The attack bluff against the other side needs a side like the one it attacks (here, both hostile), and not a public pact friend.
    expect(plan(hostile, "attack").falsehood?.claim).toBe("yes");
    expect(plan({ ...hostile, [`${attacker}>${subject}`]: 85 }, "attack").falsehood).toBeUndefined();
    expect(plan(hostile, "attack", true).falsehood).toBeUndefined();
    // A false yes to joining against a friend (trust at the neutral band or more) is never told.
    const grudge = { ...hostile, [`${attacker}>${subject}`]: 90 };
    expect(plan(grudge, "join").truth.claim).toBe("no-friend");
    expect(plan(grudge, "join").falsehood).toBeUndefined();
    // And a side far from every army and border of the computer is not named in a bluff. Europe has pairs like that.
    const sides = europe.factions.map((faction) => faction.id);
    let tried = 0;
    for (const self of sides) {
      for (const victim of sides) {
        const attack = victim === self ? undefined : attackOn(europe, board(europe), self, victim);
        if (attack === undefined) continue;
        const view = treatyViewFor(europe, board(europe), self);
        for (const far of sides.filter(
          (side) => side !== self && side !== victim && !reaches(view, self, side) && !bordering(view, self, side)
        )) {
          tried += 1;
          const bluff = planFor(
            europe,
            board(europe),
            self,
            victim,
            { intent: "attack", subject: far },
            { orders: [attack] },
            [self, victim],
            0.5
          );
          expect(bluff.falsehood, `${self} bluffing against ${far}`).toBeUndefined();
        }
      }
    }
    expect(tried).toBeGreaterThan(5);
  });
});
