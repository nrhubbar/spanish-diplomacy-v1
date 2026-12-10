// The wars and treaties a scenario starts with, as data. The schema, every loader refusal,
// the board built from it (wars, treaties in force on turn 1, the pacts they form), the goal check seeing the
// starting treaties, and both shipped scenarios' starts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkClauses } from "../../main/engine/diplomacy/clauses";
import { diplomacyOf, isActive } from "../../main/engine/diplomacy/state";
import { startDiplomacy, startTreatyId } from "../../main/engine/diplomacy/start";
import { atWar, stance } from "../../main/engine/diplomacy/trust";
import { conditionMet } from "../../main/engine/manifest/conditions";
import { initialGameState } from "../../main/engine/resolution";
import type {
  Clause,
  DiplomacyStart,
  FactionId,
  GameState,
  Scenario,
  ScenarioId,
  StartClause
} from "../../main/engine/types";
import { goalEnds, goalHolds, victoryProgress } from "../../main/engine/victory";
import { outcomesFor, viewFor } from "../../main/engine/visibility";
import { loadRules, PackageValidationError } from "../../main/scenarios/loader";
import { scenarioSchema } from "../../main/scenarios/schema/scenarioSchema";
import { shippedRegistry } from "../support/support";
import { turn } from "./fixture";

type Json = Record<string, unknown>;
const spainPath = "src/scenarios/spanish-civil-war-1936/scenario.json";
const spainDocument = JSON.parse(readFileSync(spainPath, "utf8")) as Json;
const f = (id: string): FactionId => id as FactionId;
const [republic, north, south] = [f("republic"), f("north"), f("south")];

const pact = (members: readonly string[], extra: Json = {}): Json => ({
  "@type": "non-aggression",
  "@data": { members, ...extra }
});
const subsidy = (from: string, to: string, amount: number): Json => ({
  "@type": "subsidy",
  "@data": { amount, from, resourceId: "funds", to }
});
const passage = (from: string, to: string, territoryIds: readonly string[]): Json => ({
  "@type": "passage",
  "@data": { from, territoryIds, to }
});
const trade = (a: string, b: string): Json => ({ "@type": "trade-agreement", "@data": { a, b } });
const treaty = (
  id: string,
  parties: readonly string[],
  clauses: readonly Json[],
  endTurn = 5,
  extra: Json = {}
): Json => ({ clauses, endTurn, id, parties, ...extra });

/** Spain's document with its start block replaced (and other parts changed by `mutate`). */
function spainWith(start: Json, mutate: (document: Json) => void = () => undefined): Json {
  const document = structuredClone(spainDocument);
  (document["diplomacy"] as Json)["start"] = start;
  mutate(document);
  return document;
}

/** What the loader says of a document: nothing when it loads. */
function issuesOf(document: Json): readonly string[] {
  try {
    loadRules({ scenarioDocument: document, scenarioPath: "scenario.json" });
    return [];
  } catch (error) {
    if (error instanceof PackageValidationError) return error.issues;
    throw error;
  }
}

const load = (document: Json): Scenario =>
  loadRules({ scenarioDocument: document, scenarioPath: "scenario.json" }).scenario;
const shipped = (id: string): Scenario => shippedRegistry().require(id as ScenarioId).scenario;

describe("the start block's schema", () => {
  it("reads wars and treaties, each with citations, and the clauses that stand for a treaty's turns", () => {
    const parsed = scenarioSchema.parse(
      spainWith({
        treaties: [
          treaty(
            "t",
            ["north", "south"],
            [
              pact(["north", "south"], { pact: "coalition", secret: true }),
              subsidy("north", "south", 1),
              passage("north", "south", ["navarra"]),
              trade("north", "south"),
              { "@type": "open-books", "@data": { shown: "north", viewer: "south" } }
            ]
          )
        ],
        wars: [{ between: ["republic", "north"] }]
      })
    );
    expect(parsed.diplomacy?.start?.treaties[0]?.clauses.map((clause) => clause.kind)).toEqual([
      "non-aggression",
      "subsidy",
      "passage",
      "trade-agreement",
      "open-books"
    ]);
    expect(parsed.diplomacy?.start?.wars[0]?.sources).toEqual([]);
  });

  it("defaults both lists to empty, and is absent from a scenario that has none", () => {
    expect(scenarioSchema.parse(spainWith({})).diplomacy?.start).toEqual({ treaties: [], wars: [] });
    const without = spainWith({}, (document) => {
      delete (document["diplomacy"] as Json)["start"];
    });
    expect(scenarioSchema.parse(without).diplomacy?.start).toBeUndefined();
    expect(issuesOf(without)).toEqual([]);
    expect(initialGameState(load(without)).diplomacy).toBeUndefined();
  });

  it.each([
    [
      "a clause that acts once at signing",
      {
        treaties: [
          treaty(
            "t",
            ["north", "south"],
            [{ "@type": "transfer", "@data": { amount: 1, from: "north", resourceId: "funds", to: "south" } }]
          )
        ]
      }
    ],
    [
      "a pact of play joined by id",
      { treaties: [treaty("t", ["north", "south"], [pact(["north", "south"], { pactId: "x" })])] }
    ],
    ["a treaty with no clause", { treaties: [treaty("t", ["north", "south"], [])] }],
    ["a treaty with one party", { treaties: [treaty("t", ["north"], [trade("north", "south")])] }],
    ["an end turn of 0", { treaties: [treaty("t", ["north", "south"], [trade("north", "south")], 0)] }],
    ["a war of three sides", { wars: [{ between: ["north", "south", "republic"] }] }]
  ])("refuses %s", (_name, start) => {
    expect(scenarioSchema.safeParse(spainWith(start)).success).toBe(false);
  });
});

describe("the loader's checks on the document", () => {
  it.each([
    [
      "an unknown side at war",
      { wars: [{ between: ["republic", "nobody"] }] },
      'diplomacy.start.wars[0].between: unknown faction "nobody" (L3)'
    ],
    [
      "a side at war with itself",
      { wars: [{ between: ["north", "north"] }] },
      'diplomacy.start.wars[0]: "north" cannot be at war with itself'
    ],
    [
      "the same war twice, in either order",
      { wars: [{ between: ["north", "south"] }, { between: ["south", "north"] }] },
      'diplomacy.start.wars[1]: "south" and "north" are already listed at war'
    ],
    [
      "an unknown source",
      { wars: [{ between: ["north", "south"], sources: [{ sourceId: "no-such-book" }] }] },
      'diplomacy.start.wars[0].sources: unknown source "no-such-book" (L3)'
    ],
    [
      "two treaties with one id",
      {
        treaties: [
          treaty("t", ["north", "south"], [trade("north", "south")]),
          treaty("t", ["north", "republic"], [trade("north", "republic")])
        ]
      },
      'diplomacy.start.treaties: duplicate id "t" (L2)'
    ],
    [
      "an unknown party",
      { treaties: [treaty("t", ["north", "nobody"], [trade("north", "south")])] },
      'diplomacy.start.treaties[0].parties: unknown faction "nobody" (L3)'
    ],
    [
      "an unknown side in a clause",
      {
        treaties: [
          treaty(
            "t",
            ["north", "south"],
            [
              subsidy("north", "nobody", 1),
              passage("ghost", "south", ["navarra"]),
              trade("north", "phantom"),
              { "@type": "open-books", "@data": { shown: "spectre", viewer: "south" } }
            ]
          )
        ]
      },
      'diplomacy.start.treaties[0].clauses[0]: unknown faction "nobody" (L3)'
    ],
    [
      "an unknown source on a treaty",
      {
        treaties: [
          treaty("t", ["north", "south"], [trade("north", "south")], 5, { sources: [{ sourceId: "no-such-book" }] })
        ]
      },
      'diplomacy.start.treaties[0].sources: unknown source "no-such-book" (L3)'
    ],
    [
      "a secret starting clause, since the scenario file every player has holds it",
      {
        treaties: [
          treaty("t", ["north", "south"], [trade("north", "south"), pact(["north", "south"], { secret: true })])
        ]
      },
      "diplomacy.start.treaties[0].clauses[1]: a starting clause cannot be secret: starting treaties are public, because the scenario file every player has holds them"
    ]
  ])("refuses %s", (_name, start, issue) => {
    expect(issuesOf(spainWith(start))).toContain(issue);
  });

  it("names every unknown side of every clause type", () => {
    const issues = issuesOf(
      spainWith({
        treaties: [
          treaty(
            "t",
            ["north", "south"],
            [
              subsidy("north", "nobody", 1),
              passage("ghost", "south", ["navarra"]),
              trade("north", "phantom"),
              { "@type": "open-books", "@data": { shown: "spectre", viewer: "south" } }
            ]
          )
        ]
      })
    );
    for (const name of ["nobody", "ghost", "phantom", "spectre"])
      expect(issues.some((issue) => issue.includes(`"${name}"`))).toBe(true);
  });
});

describe("the loader's checks on the board: the same clause rules and limits as a treaty signed in play", () => {
  const peace = { wars: [] };
  const refusal = (
    name: string,
    start: Json,
    issue: string,
    mutate?: (document: Json) => void
  ): readonly [string, Json, string, ((document: Json) => void) | undefined] => [
    name,
    { ...peace, ...start },
    issue,
    mutate
  ];
  const limits = (document: Json): Json => (document["diplomacy"] as Json)["limits"] as Json;

  it.each([
    refusal(
      "a party named twice",
      { treaties: [treaty("t", ["north", "north"], [trade("north", "south")])] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (duplicate-party)'
    ),
    refusal(
      "more parties than the limit",
      { treaties: [treaty("t", ["north", "south", "republic"], [pact(["north", "south", "republic"])])] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (too-many-parties, at most 2)',
      (document) => {
        limits(document)["maxParties"] = 2;
      }
    ),
    refusal(
      "more clauses than the limit",
      { treaties: [treaty("t", ["north", "south"], [trade("north", "south"), pact(["north", "south"])])] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (too-many-clauses, at most 1)',
      (document) => {
        limits(document)["maxClauses"] = 1;
      }
    ),
    refusal(
      "an end turn past the longest lifetime",
      { treaties: [treaty("t", ["north", "south"], [trade("north", "south")], 11)] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (lifetime-out-of-range, at most 10)'
    ),
    refusal(
      "a clause the scenario does not allow",
      { treaties: [treaty("t", ["north", "south"], [trade("north", "south")])] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (clause-not-allowed)',
      (document) => {
        (document["diplomacy"] as Json)["clauses"] = ["transfer"];
      }
    ),
    refusal(
      "a clause naming a side that is not a party",
      { treaties: [treaty("t", ["north", "south"], [trade("north", "republic")])] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (clause-party-unknown)'
    ),
    refusal(
      "passage through ground the grantor does not hold",
      { treaties: [treaty("t", ["north", "south"], [passage("north", "south", ["madrid"])])] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (passage-not-held)'
    ),
    refusal(
      "a subsidy over the gift cap",
      { treaties: [treaty("t", ["north", "south"], [subsidy("north", "south", 10)], 10)] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (gift-cap, at most 9)'
    ),
    refusal(
      "a subsidy its payer's starting treasury cannot pay",
      { treaties: [treaty("t", ["north", "south"], [subsidy("north", "south", 30)], 10)] },
      'diplomacy.start.treaties: "t": refused by the diplomacy rules (payment-not-affordable)'
    ),
    refusal(
      "more pacts than a side may hold",
      {
        treaties: [
          treaty("a", ["north", "south"], [pact(["north", "south"])]),
          treaty("b", ["north", "republic"], [pact(["north", "republic"])])
        ]
      },
      'diplomacy.start.treaties: "b": refused by the diplomacy rules (too-many-pacts, at most 1)',
      (document) => {
        limits(document)["maxPacts"] = 1;
      }
    ),
    refusal(
      "more treaties than a side may hold",
      {
        treaties: [
          treaty("a", ["north", "south"], [trade("north", "south")]),
          treaty("b", ["north", "republic"], [trade("north", "republic")])
        ]
      },
      'diplomacy.start.treaties: "b": "north" would be party to more treaties, or treaty bytes, than the diplomacy limits allow',
      (document) => {
        limits(document)["maxTreatiesPerSide"] = 1;
      }
    ),
    refusal(
      "more treaty bytes than a side may hold",
      { treaties: [treaty("a", ["north", "south"], [trade("north", "south")])] },
      'diplomacy.start.treaties: "a": "north" would be party to more treaties, or treaty bytes, than the diplomacy limits allow',
      (document) => {
        limits(document)["maxTreatyBytes"] = 10;
      }
    ),
    refusal(
      "a pact between sides at war",
      {
        treaties: [treaty("t", ["north", "south"], [pact(["north", "south"])])],
        wars: [{ between: ["south", "north"] }]
      },
      'diplomacy.start.treaties: "t": "north" and "south" start at war, so they cannot start in a treaty together (a pact between sides at war is the peace between them)'
    ),
    refusal(
      "any treaty between sides at war",
      {
        treaties: [treaty("t", ["republic", "south", "north"], [trade("north", "south")])],
        wars: [{ between: ["republic", "north"] }]
      },
      'diplomacy.start.treaties: "t": "north" and "republic" start at war, so they cannot start in a treaty together (a pact between sides at war is the peace between them)'
    )
  ])("refuses %s", (_name, start, issue, mutate) => {
    expect(issuesOf(spainWith(start, mutate))).toEqual([issue]);
  });

  it("names a refusal that carries no limit by its code alone", () => {
    const [issue] = issuesOf(
      spainWith({ ...peace, treaties: [treaty("t", ["north", "south"], [passage("north", "south", ["madrid"])])] })
    );
    expect(issue).toBe('diplomacy.start.treaties: "t": refused by the diplomacy rules (passage-not-held)');
    expect(issue).not.toContain("at most");
  });

  it("judges each treaty on the board the ones before it left: a pact already formed counts", () => {
    const start = {
      treaties: [
        treaty("a", ["north", "south"], [pact(["north", "south"])]),
        treaty("b", ["north", "south"], [pact(["north", "south"], { pact: "defensive" })])
      ],
      wars: []
    };
    expect(
      issuesOf(
        spainWith(start, (document) => {
          ((document["diplomacy"] as Json)["limits"] as Json)["maxPacts"] = 1;
        })
      )
    ).toEqual(['diplomacy.start.treaties: "b": refused by the diplomacy rules (too-many-pacts, at most 1)']);
  });
});

describe("the board built from the data", () => {
  const start = {
    treaties: [
      treaty(
        "nationalist-pact",
        ["north", "south"],
        [
          pact(["north", "south"], { pact: "coalition" }),
          subsidy("north", "south", 1),
          passage("north", "south", ["navarra"])
        ],
        6
      ),
      treaty(
        "talks",
        ["republic", "south"],
        [{ "@type": "open-books", "@data": { shown: "south", viewer: "republic" } }],
        3
      )
    ],
    wars: [{ between: ["north", "republic"] }]
  };
  const scenario = load(spainWith(start));
  const board = initialGameState(scenario);

  it("starts with the wars, each pair in id order", () => {
    expect(board.diplomacy?.wars).toEqual([[north, republic]]);
    expect(atWar(board.diplomacy ?? {}, republic, north)).toBe(true);
    expect(atWar(board.diplomacy ?? {}, north, south)).toBe(false);
  });

  it("puts each treaty in force on turn 1 as if signed before it, the first party as its author", () => {
    const treaties = board.diplomacy?.treaties ?? [];
    expect(treaties.map((entry) => [entry.id, entry.author, entry.signedTurn, entry.endTurn])).toEqual([
      [startTreatyId("nationalist-pact"), north, 0, 6],
      [startTreatyId("talks"), republic, 0, 3]
    ]);
    for (const entry of treaties) expect(isActive(entry, board.turnNumber)).toBe(true);
    expect(treaties[1]?.clauses).toEqual([{ shown: south, type: "open-books", viewer: republic }]);
  });

  it("forms the pacts the treaties name, signed on turn 0 and ending with the treaty", () => {
    expect(
      board.diplomacy?.pacts?.map((entry) => [
        entry.type,
        entry.members,
        entry.signedTurn,
        entry.endTurn,
        entry.treatyId
      ])
    ).toEqual([["coalition", [north, south], 0, 6, startTreatyId("nationalist-pact")]]);
    expect(stance(scenario.diplomacy!.trust, board.diplomacy!, north, south)).toBe(1);
  });

  it("makes a goal's treaty-in-force condition hold from the start", () => {
    expect(conditionMet(scenario, board, south, { clause: "subsidy", kind: "treaty-in-force", with: north })).toBe(
      true
    );
    expect(
      conditionMet(scenario, board, south, { clause: "trade-agreement", kind: "treaty-in-force", with: north })
    ).toBe(false);
  });

  it("names a treaty that breaks a rule and leaves it out, so the board still builds", () => {
    const rules = scenario.diplomacy!;
    const bad: DiplomacyStart = {
      treaties: [
        { clauses: [{ a: north, b: south, type: "trade-agreement" }], endTurn: 99, id: "late", parties: [north, south] }
      ],
      wars: [
        [south, north],
        [north, south]
      ]
    };
    const bare = initialGameState({ ...scenario, diplomacy: { ...rules, start: { treaties: [], wars: [] } } });
    const built = startDiplomacy({ ...scenario, diplomacy: { ...rules, start: bad } }, bare);
    expect(built.problems).toEqual([{ refusal: { code: "lifetime-out-of-range", max: 10 }, treatyId: "late" }]);
    expect(built.state.diplomacy?.treaties).toEqual([]);
    expect(built.state.diplomacy?.wars).toEqual([[north, south]]);
  });

  it("changes nothing for a scenario without a start block", () => {
    const plain = Object.fromEntries(
      Object.entries(scenario.diplomacy!).filter(([name]) => name !== "start")
    ) as NonNullable<Scenario["diplomacy"]>;
    const without = { ...scenario, diplomacy: plain };
    expect(initialGameState(without).diplomacy).toBeUndefined();
    expect(startDiplomacy(without, initialGameState(without)).problems).toEqual([]);
  });
});

describe("L9 sees the starting treaties", () => {
  const goal = (document: Json): void => {
    (document["victory"] as Json)["goals"] = {
      ...((document["victory"] as Json)["goals"] as Json),
      south: {
        ends: true,
        requires: [{ "@type": "treaty-in-force", "@data": { clause: "non-aggression", with: "north" } }]
      }
    };
  };

  it("refuses a scenario whose starting pact meets a goal that ends the game", () => {
    expect(
      issuesOf(spainWith({ treaties: [treaty("t", ["north", "south"], [pact(["north", "south"])])], wars: [] }, goal))
    ).toEqual(["victory.goals.south: the goal holds at the start, so the game would end on turn 1 (L9)"]);
  });

  it("loads it without the starting pact", () => {
    expect(issuesOf(spainWith({ treaties: [], wars: [] }, goal))).toEqual([]);
  });
});

describe("Spain starts with every pair of sides at war", () => {
  const scenario = shipped("spanish-civil-war-1936");
  const board = initialGameState(scenario);

  it("has all three wars and no treaty", () => {
    expect(board.diplomacy?.wars).toEqual([
      [north, republic],
      [republic, south],
      [north, south]
    ]);
    for (const [a, b] of [
      [republic, north],
      [republic, south],
      [north, south]
    ] as const)
      expect(atWar(board.diplomacy ?? {}, a, b)).toBe(true);
    expect(board.diplomacy?.treaties).toEqual([]);
    expect(board.diplomacy?.pacts).toBeUndefined();
  });
});

describe("Europe 1805 starts with the treaties and wars of 1 September 1805", () => {
  const scenario = shipped("third-coalition-1805");
  const board = initialGameState(scenario);
  const diplomacy = board.diplomacy!;
  const side = (id: string): FactionId => f(id);
  const pactOf = (...members: readonly string[]) =>
    diplomacy.pacts?.find(
      (entry) => members.every((id) => entry.members.includes(side(id))) && entry.members.length === members.length
    );

  it("is at war where a formal war stood", () => {
    expect(diplomacy.wars).toEqual([
      [side("france"), side("united-kingdom")],
      [side("batavian-republic"), side("united-kingdom")],
      [side("spain"), side("united-kingdom")],
      [side("ottoman-empire"), side("serbia")]
    ]);
    expect(atWar(diplomacy, side("austria"), side("france"))).toBe(false);
    expect(atWar(diplomacy, side("prussia"), side("france"))).toBe(false);
  });

  it("has the Third Coalition, the French alliance, the Bogenhausen pact (public, as every start is) and the Russo-Ottoman alliance in force on turn 1", () => {
    expect(pactOf("united-kingdom", "russia", "austria")?.type).toBe("coalition");
    expect(pactOf("france", "spain", "batavian-republic")?.type).toBe("coalition");
    expect(pactOf("france", "bavaria")?.type).toBe("defensive");
    expect((diplomacy.pacts ?? []).filter((entry) => entry.secret === true)).toEqual([]);
    expect(diplomacy.treaties.flatMap((entry) => entry.clauses).filter((clause) => clause.secret === true)).toEqual([]);
    expect(pactOf("russia", "ottoman-empire")?.type).toBe("non-aggression");
    for (const entry of diplomacy.pacts ?? [])
      expect(entry.signedTurn < board.turnNumber && board.turnNumber <= entry.endTurn).toBe(true);
    for (const entry of diplomacy.treaties) expect(isActive(entry, board.turnNumber)).toBe(true);
  });

  it("pays British subsidies to Russia, Austria and Sweden, and gives passage for the armies of the time", () => {
    const clauses = diplomacy.treaties.flatMap((entry) => entry.clauses) as readonly StartClause[];
    const subsidies = clauses.flatMap((clause) => (clause.type === "subsidy" ? [`${clause.from}>${clause.to}`] : []));
    expect(subsidies).toEqual(["united-kingdom>russia", "united-kingdom>austria", "united-kingdom>sweden"]);
    const passages = clauses.flatMap((clause) => (clause.type === "passage" ? [`${clause.from}>${clause.to}`] : []));
    expect(passages).toEqual(["austria>russia", "sweden>united-kingdom", "batavian-republic>france"]);
    expect(
      conditionMet(scenario, board, side("portugal"), {
        clause: "trade-agreement",
        kind: "treaty-in-force",
        with: side("united-kingdom")
      })
    ).toBe(true);
  });

  it("leaves Prussia, Naples, and Württemberg and Baden bound by nothing", () => {
    for (const id of ["prussia", "naples", "swabian-electorates"])
      expect(diplomacy.treaties.some((entry) => entry.parties.includes(side(id)))).toBe(false);
  });

  it("lets Britain meet its goal of three trade agreements at once while Methuen stands", () => {
    const [uk, russia, austria, naples] = ["united-kingdom", "russia", "austria", "naples"].map(side) as [
      FactionId,
      FactionId,
      FactionId,
      FactionId
    ];
    const rules = scenario.diplomacy!;
    const tradeWith = (other: FactionId): Clause => ({ a: uk, b: other, type: "trade-agreement" });
    const check = (state: GameState, other: FactionId) =>
      checkClauses({ lifetime: 10, parties: [uk, other], rules, scenario, state, viewer: uk }, [tradeWith(other)]);
    const signed = (state: GameState, others: readonly FactionId[]): GameState => ({
      ...state,
      diplomacy: {
        ...diplomacyOf(state),
        treaties: [
          ...diplomacyOf(state).treaties,
          ...others.map((other) => ({
            author: uk,
            clauses: [tradeWith(other)],
            endTurn: state.turnNumber + 10,
            id: `uk-${other}`,
            parties: [uk, other],
            signedTurn: state.turnNumber - 1
          }))
        ]
      }
    });
    expect(rules.trade.maxPerFaction).toBe(10);
    const two = signed(board, [russia, austria]);
    expect(check(board, russia)).toBeUndefined();
    expect(check(two, naples)).toBeUndefined();
    const met = signed(two, [naples]);
    for (const other of [russia, austria, naples])
      expect(conditionMet(scenario, met, uk, { clause: "trade-agreement", kind: "treaty-in-force", with: other })).toBe(
        true
      );
    // Methuen still stands, so Portugal's goal keeps its trade with Britain.
    expect(
      conditionMet(scenario, met, side("portugal"), { clause: "trade-agreement", kind: "treaty-in-force", with: uk })
    ).toBe(true);
  });

  it("meets no goal that ends the game at the start", () => {
    const progress = victoryProgress(scenario, board);
    expect(
      scenario.factions.filter(({ id }) => goalEnds(scenario, id) && goalHolds(scenario, board, id, progress))
    ).toEqual([]);
  });

  it("shows every side the same public pacts, and turn 1's results keep the views whole", () => {
    const viewers = [side("united-kingdom"), side("france"), side("bavaria"), undefined];
    const pactsSeen = (state: GameState, viewer: FactionId | undefined) =>
      (viewFor(scenario, state, viewer).diplomacy?.pacts ?? []).map((entry) => [
        entry.id,
        entry.type,
        [...entry.members].sort()
      ]);
    const all = (diplomacy.pacts ?? []).map((entry) => [entry.id, entry.type, [...entry.members].sort()]);
    for (const viewer of viewers) expect(pactsSeen(board, viewer)).toEqual(all);
    const outsider = viewFor(scenario, board, side("united-kingdom")).diplomacy!;
    const bogenhausen = outsider.treaties.find((entry) => entry.id === startTreatyId("bogenhausen"));
    expect(bogenhausen).toMatchObject({
      clauses: [{ members: [side("france"), side("bavaria")], pact: "defensive", type: "non-aggression" }],
      parties: [side("france"), side("bavaria")]
    });
    expect(outsider.treaties).toHaveLength(diplomacy.treaties.length);
    expect(outsider.wars).toEqual(diplomacy.wars);
    const result = turn(scenario, board);
    expect(result.outcomes.filter((outcome) => outcome.kind === "pact-formed")).toEqual([]);
    for (const viewer of viewers) {
      const seen = new Set(pactsSeen(result.finalState, viewer).map(([id]) => id));
      const named = outcomesFor(scenario, result.finalState, result.outcomes, viewer).flatMap((outcome) =>
        "pactId" in outcome && typeof outcome.pactId === "string" ? [outcome.pactId] : []
      );
      for (const id of named) expect(seen.has(id)).toBe(true);
      expect(pactsSeen(result.finalState, viewer)).toEqual(pactsSeen(result.finalState, undefined));
    }
  });
});
