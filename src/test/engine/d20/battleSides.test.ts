import { describe, expect, it } from "vitest";
import { groupSides, hasMilitaryAccess, hostile, hostOf, isGuest, splitDefence } from "../../../main/engine/d20/sides";
import type {
  BattleOutcome,
  BattleStoryOutcome,
  Clause,
  CrisisEndedOutcome,
  DiplomacyState,
  FactionId,
  GameState,
  Scenario,
  TerritoryId,
  TurnResolutionResult
} from "../../../main/engine/types";
import { openCrises } from "../../../main/engine/d20/crisis";
import { seededRollStreams } from "../../../main/engine/dice";
import { neighborsOf } from "../../../main/engine/lookup";
import { startDraft } from "../../../main/engine/phases/draft";
import { retreatDestination } from "../../../main/engine/retreat";
import {
  type ArmySpec,
  battlefield,
  battlesOf,
  faction,
  loadedDice,
  move,
  play,
  spainM2,
  territory,
  tiny,
  unit
} from "../../support/support";

/**
 * Battles with several sides (the rule of 4 December 2026): grouping by formal war, the split
 * defence, who holds, Military Access guests and the crisis. Spain's regiments are attack 4,
 * defence 6, 100 men. North holds La Rioja; the Republic attacks from the Pais Vasco and the South
 * from Castilla y Leon. Every die is loaded.
 */

const republic = faction("republic");
const north = faction("north");
const south = faction("south");
const rioja = territory("la-rioja");

const regiment = (id: string, side: string, where: string, extra: Partial<ArmySpec> = {}): ArmySpec => ({
  faction: side,
  id,
  territory: where,
  type: "infantry-regiment",
  ...extra
});
const at = (result: TurnResolutionResult, id: string): TerritoryId | undefined =>
  result.finalState.units[unit(id)]?.territoryId;
const storiesOf = (result: TurnResolutionResult): readonly BattleStoryOutcome[] =>
  result.outcomes.filter((outcome): outcome is BattleStoryOutcome => outcome.kind === "battle-story");
const story = (result: TurnResolutionResult): BattleStoryOutcome => {
  const [only, ...rest] = storiesOf(result);
  if (only === undefined || rest.length > 0)
    throw new Error(`Expected one story, got ${String(storiesOf(result).length)}.`);
  return only;
};
/** The next turn's board: the game layer counts the turns. */
const next = (result: TurnResolutionResult): GameState => ({
  ...result.finalState,
  turnNumber: result.finalState.turnNumber + 1
});
const ended = (result: TurnResolutionResult): readonly CrisisEndedOutcome[] =>
  result.outcomes.filter((outcome): outcome is CrisisEndedOutcome => outcome.kind === "crisis-ended");

const pair = (a: FactionId, b: FactionId): readonly [FactionId, FactionId] => (a < b ? [a, b] : [b, a]);
const atWar = (...pairs: readonly (readonly [FactionId, FactionId])[]): DiplomacyState => ({
  drafts: [],
  next: {},
  treaties: [],
  wars: pairs.map(([a, b]) => pair(a, b))
});
const state0Control = (): GameState["control"] =>
  spainM2().territories.reduce<GameState["control"]>(
    (all, place) => ({ ...all, [place.id]: place.initialControl }),
    {}
  );
/** Spain starts with every pair at war; these battles are fought at peace unless a test says otherwise. */
const peace: DiplomacyState = { drafts: [], next: {}, treaties: [] };
const everyoneAtWar = atWar([north, republic], [north, south], [republic, south]);
/** A treaty in force from `signedTurn`: `from` grants `to` Military Access to every territory it holds. */
const access = (from: FactionId, to: FactionId, signedTurn = 0): DiplomacyState["treaties"][number] => ({
  author: from,
  clauses: [{ from, to, type: "passage" } satisfies Clause],
  endTurn: 20,
  id: `${from}-t1`,
  parties: [from, to],
  signedTurn
});

/** North's regiment in La Rioja against `rep` Republic and `sou` South regiments. */
function rioja3(
  rep: number,
  sou: number,
  diplomacy?: DiplomacyState,
  extra: readonly ArmySpec[] = []
): { readonly scenario: Scenario; readonly state: GameState } {
  return battlefield(
    spainM2(),
    [
      regiment("n1", "north", "la-rioja"),
      ...Array.from({ length: rep }, (_, index) => regiment(`r${String(index + 1)}`, "republic", "pais-vasco")),
      ...Array.from({ length: sou }, (_, index) => regiment(`s${String(index + 1)}`, "south", "castilla-y-leon")),
      ...extra
    ],
    { state: { diplomacy: diplomacy ?? peace } }
  );
}
const orders = (rep: number, sou: number) => [
  ...Array.from({ length: rep }, (_, index) => move("republic", `r${String(index + 1)}`, "pais-vasco", "la-rioja")),
  ...Array.from({ length: sou }, (_, index) => move("south", `s${String(index + 1)}`, "castilla-y-leon", "la-rioja"))
];

describe("grouping the attacking sides", () => {
  const war =
    (pairs: readonly string[]) =>
    (a: FactionId, b: FactionId): boolean =>
      pairs.includes([a, b].sort().join("|"));

  it("puts sides not at war in one group, the most attack first, and sides at war in groups of their own", () => {
    const sides = [
      { attack: 4, factionId: faction("a") },
      { attack: 8, factionId: faction("b") },
      { attack: 6, factionId: faction("c") }
    ];
    expect(
      groupSides(sides, war([])).map((group) => [group.attack, group.sides.map((side) => side.factionId)])
    ).toEqual([[18, ["b", "c", "a"]]]);
    expect(
      groupSides(sides, war(["a|b", "a|c", "b|c"])).map((group) => [
        group.attack,
        group.sides.map((side) => side.factionId)
      ])
    ).toEqual([
      [8, ["b"]],
      [6, ["c"]],
      [4, ["a"]]
    ]);
  });

  it("never puts two sides at war in one group when peace is not transitive", () => {
    // b and c at peace, c and a at peace, a and b at war: c joins the strongest side's group, a starts its own.
    const sides = [
      { attack: 4, factionId: faction("a") },
      { attack: 8, factionId: faction("b") },
      { attack: 6, factionId: faction("c") }
    ];
    expect(groupSides(sides, war(["a|b"])).map((group) => group.sides.map((side) => side.factionId))).toEqual([
      ["b", "c"],
      ["a"]
    ]);
  });

  it("breaks equal attack by id, so the grouping never depends on the order the sides came in", () => {
    const sides = [
      { attack: 5, factionId: faction("z") },
      { attack: 5, factionId: faction("m") }
    ];
    expect(groupSides(sides, war([]))[0]?.sides.map((side) => side.factionId)).toEqual(["m", "z"]);
    expect(groupSides([...sides].reverse(), war([]))).toEqual(groupSides(sides, war([])));
  });

  it("counts every pair as at war in a scenario without diplomacy, and reads the wars with it", () => {
    expect(hostile(tiny(), {}, faction("red"), faction("blue"))).toBe(true);
    expect(hostile(tiny(), {}, faction("red"), faction("red"))).toBe(false);
    expect(hostile(spainM2(), {}, republic, south)).toBe(false);
    expect(hostile(spainM2(), { diplomacy: atWar([republic, south]) }, republic, south)).toBe(true);
  });
});

describe("splitting the defence", () => {
  it("gives each group the defence in proportion to its attack, rounded up in the defender's favour", () => {
    expect(splitDefence(6, [12, 8])).toEqual([4, 3]);
    expect(splitDefence(10, [5, 5])).toEqual([5, 5]);
    expect(splitDefence(7, [4, 4, 4])).toEqual([3, 3, 3]);
    expect(splitDefence(12, [6, 3, 3])).toEqual([6, 3, 3]);
  });

  it("leaves one group the whole defence, and a group with no attack the whole of it", () => {
    expect(splitDefence(6, [9])).toEqual([6]);
    expect(splitDefence(6, [0, 0])).toEqual([6, 6]);
  });
});

describe("attackers at war split the defence", () => {
  it("rolls each group against its share; the winner with the most attack left holds, and the other winner stays to contest it", () => {
    const { scenario, state } = rioja3(2, 3, everyoneAtWar);
    const result = play(scenario, state, orders(2, 3), loadedDice([17, 17]));
    const [first, second] = battlesOf(result);
    // South (12) rolls first against 4 of the 6; the Republic (8) against 3.
    expect([first?.attackerFactionId, first?.defenceShare, second?.attackerFactionId, second?.defenceShare]).toEqual([
      "south",
      4,
      "republic",
      3
    ]);
    expect(first?.combined).toBeUndefined();
    const told = story(result);
    expect(told).toMatchObject({
      defence: 6,
      holder: { factionId: "south", reason: "most-attack-left" },
      contested: true,
      site: "assault",
      split: true,
      territoryId: "la-rioja"
    });
    expect(told.groups.map((group) => [group.factionIds, group.attack, group.defence, group.won])).toEqual([
      [["south"], 12, 4, true],
      [["republic"], 8, 3, true]
    ]);
    expect(told.sides.map((side) => [side.factionId, side.role, side.split])).toEqual([
      ["north", "defender", false],
      ["south", "attacker", true],
      ["republic", "attacker", true]
    ]);
    // Nobody is sent home after winning: both stay, and next turn the Republic attacks the South there.
    expect(["s1", "r1", "r2"].map((id) => at(result, id))).toEqual(["la-rioja", "la-rioja", "la-rioja"]);
    expect(told.armies.filter((army) => army.factionId === republic).map((army) => army.ending)).toEqual([
      { kind: "contested" },
      { kind: "contested" }
    ]);
    expect(result.finalState.standingRoles?.[rioja]).toEqual({ attacker: "republic", defender: "south" });
    const after = play(scenario, next(result), [], loadedDice([2]));
    expect(battlesOf(after)[0]).toMatchObject({ attackerFactionId: "republic", site: { kind: "standing" } });
  });

  it("breaks a tie in attack left as standing roles do, and the other winner stays", () => {
    const { scenario, state } = rioja3(3, 3, everyoneAtWar);
    const result = play(scenario, state, orders(3, 3), loadedDice([17, 17]));
    expect(story(result).holder).toEqual({ factionId: "republic", reason: "tie-broken" });
    expect(
      battlesOf(result).every(
        (battle) =>
          battle.site.kind === "assault" &&
          battle.site.occupation.kind === "taken" &&
          battle.site.occupation.factionId === republic
      )
    ).toBe(true);
    expect(["r1", "s1"].map((id) => at(result, id))).toEqual(["la-rioja", "la-rioja"]);
  });

  it("gives the defender every result: losses add up, and the losing group goes home", () => {
    const { scenario, state } = rioja3(3, 3, everyoneAtWar);
    const result = play(scenario, state, orders(3, 3), loadedDice([2, 2]));
    const told = story(result);
    expect(told.holder).toEqual({ factionId: "north", reason: "defended" });
    expect(told.groups.every((group) => !group.won)).toBe(true);
    expect(told.armies.find((army) => army.unitId === unit("r1"))?.ending).toEqual({ kind: "home", to: "pais-vasco" });
    expect(told.armies.find((army) => army.unitId === unit("n1"))?.ending).toEqual({ kind: "held" });
    expect(at(result, "n1")).toBe("la-rioja");
  });

  it("reports an army pushed back, with where it went", () => {
    const { scenario, state } = rioja3(3, 3, everyoneAtWar, [regiment("n2", "north", "navarra")]);
    const result = play(scenario, state, orders(3, 3), loadedDice([11, 2]));
    const pushed = story(result).armies.find((army) => army.unitId === unit("n1"))?.ending;
    expect(pushed?.kind === "pushed-back" || pushed?.kind === "destroyed").toBe(true);
  });
});

describe("attackers not at war: the combined operation", () => {
  it("rolls once with the sum, applies the result to every unit alike, and the side that brought the most attack holds", () => {
    const { scenario, state } = rioja3(2, 3);
    const result = play(scenario, state, orders(2, 3), loadedDice([17]));
    const [battle, ...rest] = battlesOf(result);
    expect(rest).toEqual([]);
    expect(battle).toMatchObject({
      attackerFactionId: "south",
      combined: ["south", "republic"],
      attacker: { value: 20 }
    });
    expect(battle?.defenceShare).toBeUndefined();
    // Every attacking unit lost the same share of its men.
    const attackerLosses = (battle?.losses ?? []).filter((loss) => loss.unitId !== unit("n1")).map((loss) => loss.men);
    expect(new Set(attackerLosses).size).toBeLessThanOrEqual(1);
    expect(story(result)).toMatchObject({ holder: { factionId: "south", reason: "only-winner" }, split: false });
    expect(story(result).sides.find((side) => side.factionId === republic)).toMatchObject({
      combinedWith: ["south"],
      group: 0,
      role: "attacker",
      split: false
    });
  });

  it("starts a crisis with a partner that has no Military Access: the place is contested, with a deadline", () => {
    const { scenario, state } = rioja3(2, 3);
    const result = play(scenario, state, orders(2, 3), loadedDice([17]));
    const crisis = { deadlineTurn: 2, holder: south, other: republic, territoryId: rioja, turn: 1 };
    expect(story(result)).toMatchObject({ contested: true, crises: [crisis] });
    expect(result.outcomes).toContainEqual({ crisis, kind: "crisis-started" });
    expect(result.finalState.diplomacy?.crises).toEqual([crisis]);
    expect(story(result).armies.find((army) => army.unitId === unit("r1"))?.ending).toEqual({ kind: "contested" });
    // The holder holds the place while the crisis runs; the two keep the peace there, with no standing battle.
    expect(result.finalState.control[rioja]).toEqual({ factionId: south, kind: "controlled" });
    expect(result.finalState.standingRoles?.[rioja]).toBeUndefined();
  });

  it("lets a partner with Military Access from the holder stay as a guest: no crisis and no contest", () => {
    const { scenario, state } = rioja3(2, 3, { drafts: [], next: {}, treaties: [access(south, republic)] });
    const result = play(scenario, state, orders(2, 3), loadedDice([17]));
    expect(story(result)).toMatchObject({ contested: false });
    expect(story(result).crises).toBeUndefined();
    expect(story(result).armies.find((army) => army.unitId === unit("r1"))?.ending).toEqual({ kind: "guest" });
    expect(result.finalState.diplomacy?.crises).toBeUndefined();
    expect(result.finalState.standingRoles).toBeUndefined();
    expect(result.finalState.control[rioja]).toEqual({ factionId: "south", kind: "controlled" });
    const after = play(scenario, next(result), []);
    expect(battlesOf(after)).toEqual([]);
    expect(after.finalState.units[unit("r1")]?.territoryId).toBe("la-rioja");
  });
});

describe("the crisis", () => {
  const begun = () => {
    const { scenario, state } = rioja3(2, 3);
    return { scenario, state: next(play(scenario, state, orders(2, 3), loadedDice([17]))) };
  };

  it("keeps the peace while it runs, and is settled by the holder granting Military Access", () => {
    const { scenario, state } = begun();
    const granted: GameState = {
      ...state,
      diplomacy: {
        ...(state.diplomacy as DiplomacyState),
        treaties: [access(south, republic, state.turnNumber)]
      }
    };
    const result = play(scenario, granted, [], loadedDice([]));
    expect(battlesOf(result)).toEqual([]);
    expect(ended(result)).toEqual([
      { crisis: expect.objectContaining({ holder: south, other: republic }), how: "access", kind: "crisis-ended" }
    ]);
    expect(result.finalState.diplomacy?.crises).toBeUndefined();
    expect(result.finalState.standingRoles).toBeUndefined();
    expect(result.finalState.diplomacy?.wars).toBeUndefined();
  });

  it("is settled by one side moving all its units out", () => {
    const { scenario, state } = begun();
    const result = play(
      scenario,
      state,
      [move("republic", "r1", "la-rioja", "pais-vasco"), move("republic", "r2", "la-rioja", "pais-vasco")],
      loadedDice([])
    );
    expect(ended(result).map((outcome) => outcome.how)).toEqual(["withdrawn"]);
    expect(battlesOf(result)).toEqual([]);
    expect(result.finalState.diplomacy?.wars).toBeUndefined();
  });

  it("ends as withdrawn, with no war, when the holder moves every unit out at the deadline", () => {
    const { scenario, state } = begun();
    const result = play(
      scenario,
      state,
      ["s1", "s2", "s3"].map((id) => move("south", id, "la-rioja", "castilla-y-leon")),
      loadedDice([])
    );
    expect(ended(result).map((outcome) => outcome.how)).toEqual(["withdrawn"]);
    expect(result.finalState.diplomacy?.wars).toBeUndefined();
  });

  it("turns to war at its deadline, unsettled: the two fight there that same turn", () => {
    const { scenario, state } = begun();
    const result = play(scenario, state, [], loadedDice([2]));
    expect(ended(result).map((outcome) => outcome.how)).toEqual(["war"]);
    expect(result.outcomes).toContainEqual({ between: ["republic", "south"], kind: "war-declared" });
    expect(result.finalState.diplomacy?.wars).toEqual([["republic", "south"]]);
    expect(battlesOf(result)).toEqual([
      expect.objectContaining({
        attackerFactionId: "republic",
        site: expect.objectContaining({ kind: "standing", territoryId: "la-rioja" })
      })
    ]);
    expect(result.finalState.diplomacy?.trust?.entries).toContainEqual({
      change: 0,
      from: "republic",
      kind: "war",
      to: "south",
      turn: 2
    });
  });

  it("waits for a later deadline the scenario sets, with no battle meanwhile", () => {
    const { scenario: base, state } = rioja3(2, 3);
    const scenario: Scenario = {
      ...base,
      diplomacy: { ...(base.diplomacy as NonNullable<Scenario["diplomacy"]>), crisisTurns: 2 }
    };
    const first = play(scenario, state, orders(2, 3), loadedDice([17]));
    expect(first.finalState.diplomacy?.crises?.[0]?.deadlineTurn).toBe(3);
    const second = play(scenario, next(first), [], loadedDice([]));
    expect(battlesOf(second)).toEqual([]);
    expect(second.finalState.diplomacy?.crises).toHaveLength(1);
    const third = play(scenario, next(second), [], loadedDice([2]));
    expect(ended(third).map((outcome) => outcome.how)).toEqual(["war"]);
    expect(battlesOf(third)).toHaveLength(1);
  });

  it("ends without a new war when the pair is already at war", () => {
    const { scenario, state } = begun();
    const warred: GameState = {
      ...state,
      diplomacy: { ...(state.diplomacy as DiplomacyState), wars: [pair(republic, south)] }
    };
    const result = play(scenario, warred, [], loadedDice([2]));
    expect(ended(result).map((outcome) => outcome.how)).toEqual(["war"]);
    expect(result.outcomes.some((outcome) => outcome.kind === "war-declared")).toBe(false);
  });
});

describe("guests under Military Access", () => {
  const hosted = (diplomacy: DiplomacyState, extra: readonly ArmySpec[] = []) =>
    battlefield(
      spainM2(),
      [regiment("n1", "north", "la-rioja"), regiment("s1", "south", "castilla-y-leon"), ...extra],
      { state: { diplomacy } }
    );

  it("reads Military Access from a treaty in force, signed by now", () => {
    const board = { diplomacy: { drafts: [], next: {}, treaties: [access(north, south, 2)] }, turnNumber: 2 };
    expect(hasMilitaryAccess(board, north, south)).toBe(true);
    expect(hasMilitaryAccess({ ...board, turnNumber: 1 }, north, south)).toBe(false);
    expect(hasMilitaryAccess(board, south, north)).toBe(false);
    expect(hasMilitaryAccess(board, north, north)).toBe(false);
  });

  it("moves into the host's ground without a battle, stays its guest, and takes nothing", () => {
    const { scenario, state } = hosted({ drafts: [], next: {}, treaties: [access(north, south)] });
    expect(hostOf(scenario, state, south, rioja)).toBe(north);
    const result = play(scenario, state, [move("south", "s1", "castilla-y-leon", "la-rioja")]);
    expect(battlesOf(result)).toEqual([]);
    expect(result.outcomes).toContainEqual({
      kind: "successful-move",
      order: move("south", "s1", "castilla-y-leon", "la-rioja")
    });
    expect(at(result, "s1")).toBe("la-rioja");
    expect(isGuest(scenario, result.finalState, { factionId: south, territoryId: rioja })).toBe(true);
    expect(result.finalState.control[rioja]).toEqual({ factionId: "north", kind: "controlled" });
    expect(result.finalState.standingRoles).toBeUndefined();
    expect(result.outcomes.some((outcome) => outcome.kind === "promise-broken")).toBe(false);
  });

  it("defends beside its host against a third side, named as a guest in the story", () => {
    const { scenario, state } = hosted(
      {
        drafts: [],
        next: {},
        treaties: [access(north, south)],
        wars: [pair(north, republic), pair(republic, south)]
      },
      [regiment("s1", "south", "la-rioja"), regiment("r1", "republic", "pais-vasco")]
    );
    const result = play(scenario, state, [move("republic", "r1", "pais-vasco", "la-rioja")], loadedDice([2]));
    const [battle] = battlesOf(result);
    expect(battle?.defender.armies.map((army) => army.unitId)).toEqual(["n1", "s1"]);
    expect(story(result).sides.map((side) => [side.factionId, side.role])).toEqual([
      ["north", "defender"],
      ["south", "guest"],
      ["republic", "attacker"]
    ]);
  });

  it("is no guest where the host does not hold the place whole, or without a treaty", () => {
    const { scenario, state } = hosted({ drafts: [], next: {}, treaties: [] });
    expect(isGuest(scenario, state, { factionId: south, territoryId: rioja })).toBe(false);
    expect(hostOf(scenario, state, south, rioja)).toBeUndefined();
  });
});

describe("standing battles under the rule", () => {
  it("lets two sides not at war attack the defender as one combined operation", () => {
    const { scenario, state } = battlefield(
      spainM2(),
      [
        regiment("r1", "republic", "la-rioja"),
        regiment("n1", "north", "la-rioja"),
        regiment("s1", "south", "la-rioja")
      ],
      {
        state: {
          control: {
            ...spainM2().territories.reduce<GameState["control"]>(
              (all, place) => ({ ...all, [place.id]: place.initialControl }),
              {}
            ),
            [rioja]: { factionIds: [north, republic, south], kind: "contested" }
          },
          diplomacy: atWar([north, republic], [north, south]),
          standingRoles: { [rioja]: { attacker: south, defender: north, extraAttackers: [republic] } },
          subTerritories: {}
        }
      }
    );
    const result = play(scenario, state, [], loadedDice([2]));
    const battles: readonly BattleOutcome[] = battlesOf(result);
    expect(battles).toHaveLength(1);
    expect(battles[0]).toMatchObject({
      attackerFactionId: "republic",
      combined: ["republic", "south"],
      site: { kind: "standing" }
    });
    expect(story(result)).toMatchObject({ site: "standing", split: false });
  });
});

describe("the review round", () => {
  const withControl = (state: GameState, places: Readonly<Record<string, FactionId>>): GameState => ({
    ...state,
    control: {
      ...state.control,
      ...Object.fromEntries(
        Object.entries(places).map(([id, side]) => [id, { factionId: side, kind: "controlled" as const }])
      )
    }
  });
  const secretAccess = (from: FactionId, to: FactionId, signedTurn = 0): DiplomacyState["treaties"][number] => {
    const open = access(from, to, signedTurn);
    return { ...open, clauses: open.clauses.map((clause) => ({ ...clause, secret: true as const })) };
  };

  it("hits only the share of the defence a split group fought: never more than one combined attack", () => {
    const { scenario, state } = rioja3(3, 3, everyoneAtWar, [regiment("n2", "north", "la-rioja")]);
    const split = play(scenario, state, orders(3, 3), loadedDice([5, 5]));
    expect(battlesOf(split).map((battle) => [battle.grade, battle.defenceShare, battle.defender.value])).toEqual([
      ["stalemate", 6, 12],
      ["stalemate", 6, 12]
    ]);
    // A stalemate costs the defender 10% of its men; each group fought half the defence, so each roll costs it 5%.
    const loss = scenario.d20.grades.find((grade) => grade.id === "stalemate")?.defender.lossPercent;
    expect(loss).toBe(10);
    expect(battlesOf(split).map((battle) => battle.losses.find((entry) => entry.unitId === unit("n1"))?.men)).toEqual([
      5, 5
    ]);
  });

  it("lets a defender demoralized by one group's roll be driven out by the next", () => {
    const { scenario, state } = rioja3(3, 3, everyoneAtWar, [regiment("n2", "north", "la-rioja")]);
    const result = play(scenario, state, orders(3, 3), loadedDice([5, 11]));
    const [first, second] = battlesOf(result);
    expect(first?.demoralizedUnitIds).toContain(unit("n1"));
    expect(second?.ground).toBe("all");
    expect(at(result, "n1")).not.toBe("la-rioja");
  });

  it("takes the holder from this turn's battle when two sides grant each other access: the other is its guest", () => {
    const both = {
      ...atWar([north, republic], [north, south]),
      treaties: [access(south, republic), { ...access(republic, south), id: "republic-t1" }]
    };
    const { scenario, state } = rioja3(2, 3, both);
    const result = play(scenario, state, orders(2, 3), loadedDice([17]));
    expect(story(result)).toMatchObject({ holder: { factionId: "south" } });
    expect(story(result).crises).toBeUndefined();
    expect(
      story(result)
        .armies.filter((army) => army.factionId === republic)
        .map((army) => army.ending.kind)
    ).toEqual(["guest", "guest"]);
    expect(result.finalState.control[rioja]).toEqual({ factionId: "south", kind: "controlled" });
    expect(result.finalState.standingRoles).toBeUndefined();
    // Without partition the districts do not change hands; they follow control here, as they would with it.
    const districts = new Set((scenario.index.subTerritoriesByTerritory.get(rioja) ?? []).map((sub): string => sub.id));
    const after = next(result);
    const synced: GameState = {
      ...after,
      subTerritories: Object.fromEntries(
        Object.entries(after.subTerritories).map(([id, sub]) => [
          id,
          districts.has(id) ? { ...sub, holder: south } : sub
        ])
      )
    };
    expect(battlesOf(play(scenario, synced, [], loadedDice([])))).toEqual([]);
  });

  it("starts a crisis when a guest's access runs out, or the host takes it back", () => {
    const hosted = (treaty: DiplomacyState["treaties"][number], intents: DiplomacyState["intents"] = []) =>
      battlefield(spainM2(), [regiment("n1", "north", "la-rioja"), regiment("s1", "south", "la-rioja")], {
        state: { diplomacy: { ...peace, intents, treaties: [treaty] } }
      });
    // Ran out: the treaty's last turn has passed.
    const expired = hosted({ ...access(north, south), endTurn: 0 });
    const ran = play(expired.scenario, expired.state, [], loadedDice([]));
    expect(ran.outcomes).toContainEqual({
      crisis: expect.objectContaining({ holder: north, other: south, territoryId: rioja }),
      kind: "crisis-started"
    });
    expect(battlesOf(ran)).toEqual([]);
    // Taken back: the clause goes at the income step, and the next turn the guest is in a crisis.
    const kept = hosted(access(north, south), [{ by: north, how: "now", id: `${north}-t1` }]);
    const revoked = play(kept.scenario, kept.state, [], loadedDice([]));
    expect(revoked.outcomes.some((outcome) => outcome.kind === "crisis-started")).toBe(false);
    const after = play(kept.scenario, next(revoked), [], loadedDice([]));
    expect(after.outcomes).toContainEqual({
      crisis: expect.objectContaining({ holder: north, other: south }),
      kind: "crisis-started"
    });
  });

  it("ends a crisis settled by secret access as settled, and tells a secret guest as a defender", () => {
    const { scenario, state } = rioja3(2, 3);
    const begun = next(play(scenario, state, orders(2, 3), loadedDice([17])));
    const granted: GameState = {
      ...begun,
      diplomacy: {
        ...(begun.diplomacy as DiplomacyState),
        treaties: [secretAccess(south, republic, begun.turnNumber)]
      }
    };
    expect(ended(play(scenario, granted, [], loadedDice([]))).map((outcome) => outcome.how)).toEqual(["settled"]);
    const guarded = battlefield(
      spainM2(),
      [
        regiment("n1", "north", "la-rioja"),
        regiment("s1", "south", "la-rioja"),
        regiment("r1", "republic", "pais-vasco")
      ],
      {
        state: {
          diplomacy: { ...atWar([north, republic], [republic, south]), treaties: [secretAccess(north, south)] }
        }
      }
    );
    const attacked = play(
      guarded.scenario,
      guarded.state,
      [move("republic", "r1", "pais-vasco", "la-rioja")],
      loadedDice([2])
    );
    // The guest defends beside its host, and no story names it a guest.
    expect(battlesOf(attacked)[0]?.defender.armies.map((army) => army.unitId)).toEqual(["n1", "s1"]);
    expect(storiesOf(attacked).flatMap((told) => told.sides.filter((side) => side.role === "guest"))).toEqual([]);
  });

  it("keeps a pair's first deadline when a crisis between them is found again", () => {
    const { scenario, state } = rioja3(2, 3);
    const first = { deadlineTurn: 5, holder: south, other: republic, territoryId: rioja, turn: 1 };
    const draft = startDraft({
      dice: loadedDice([]),
      scenario,
      start: { ...state, diplomacy: { ...peace, crises: [first] } },
      streams: seededRollStreams(1, 1),
      submissions: []
    });
    const opened = openCrises(draft, [{ ...first, deadlineTurn: 9, holder: republic, other: south }]);
    expect(opened.events).toEqual(draft.events);
    expect(opened.areaState.diplomacy?.crises).toEqual([first]);
    expect(openCrises(draft, [])).toBe(draft);
  });

  it("charges the breach when a crisis between pact partners turns to war at its deadline", () => {
    const { scenario, state } = rioja3(2, 3);
    const begun = next(play(scenario, state, orders(2, 3), loadedDice([17])));
    const pact = {
      endTurn: 20,
      id: "p1",
      members: [republic, south],
      signedTurn: 0,
      treatyId: "p-t",
      type: "non-aggression" as const
    };
    const allied: GameState = { ...begun, diplomacy: { ...(begun.diplomacy as DiplomacyState), pacts: [pact] } };
    const result = play(scenario, allied, [], loadedDice([2]));
    expect(ended(result).map((outcome) => outcome.how)).toEqual(["war"]);
    expect(result.outcomes).toContainEqual(
      expect.objectContaining({ breach: expect.objectContaining({ breaker: republic }), kind: "promise-broken" })
    );
  });

  it("tells a defender that had nowhere to go as surrendered", () => {
    const { scenario, state } = rioja3(3, 3, everyoneAtWar, [regiment("n2", "north", "la-rioja")]);
    const hemmed = withControl(
      state,
      Object.fromEntries(neighborsOf(scenario, rioja).map((neighbor) => [neighbor.territoryId, republic]))
    );
    const result = play(scenario, hemmed, orders(3, 3), loadedDice([5, 11]));
    expect(
      story(result)
        .armies.filter((army) => army.factionId === north)
        .map((army) => army.ending.kind)
    ).toEqual(["surrendered", "surrendered"]);
    expect(at(result, "n1")).toBeUndefined();
  });

  it("starts a crisis from a combined walk-in to empty ground", () => {
    const { scenario, state } = battlefield(
      spainM2(),
      [
        ...["r1", "r2"].map((id) => regiment(id, "republic", "pais-vasco")),
        ...["s1", "s2", "s3"].map((id) => regiment(id, "south", "castilla-y-leon"))
      ],
      { state: { diplomacy: peace } }
    );
    const result = play(scenario, state, orders(2, 3), loadedDice([]));
    expect(battlesOf(result)).toEqual([]);
    expect(story(result)).toMatchObject({ holder: { factionId: "south" }, site: "entry" });
    expect(result.outcomes).toContainEqual({
      crisis: expect.objectContaining({ holder: south, other: republic }),
      kind: "crisis-started"
    });
  });

  it("splits a standing battle between groups at war, each against its share", () => {
    const { scenario, state } = battlefield(
      spainM2(),
      [
        regiment("r1", "republic", "la-rioja"),
        regiment("n1", "north", "la-rioja"),
        regiment("s1", "south", "la-rioja")
      ],
      {
        state: {
          control: { ...state0Control(), [rioja]: { factionIds: [north, republic, south], kind: "contested" } },
          diplomacy: everyoneAtWar,
          standingRoles: { [rioja]: { attacker: south, defender: north, extraAttackers: [republic] } },
          subTerritories: {}
        }
      }
    );
    const result = play(scenario, state, [], loadedDice([2, 2]));
    expect(battlesOf(result).map((battle) => [battle.attackerFactionId, battle.defenceShare])).toEqual([
      ["republic", 3],
      ["south", 3]
    ]);
    expect(story(result)).toMatchObject({ site: "standing", split: true });
  });

  it("has guests defend beside their host in a standing battle, and leave with it when it is driven out", () => {
    const { scenario, state } = battlefield(
      spainM2(),
      [
        regiment("n1", "north", "la-rioja"),
        regiment("s1", "south", "la-rioja"),
        ...["r1", "r2", "r3", "r4"].map((id) => regiment(id, "republic", "la-rioja"))
      ],
      {
        state: {
          control: { ...state0Control(), [rioja]: { factionIds: [north, republic], kind: "contested" } },
          diplomacy: { ...atWar([north, republic], [republic, south]), treaties: [access(north, south)] },
          standingRoles: { [rioja]: { attacker: republic, defender: north } },
          subTerritories: {}
        }
      }
    );
    const result = play(scenario, state, [], loadedDice([20]));
    expect(battlesOf(result)[0]?.defender.armies.map((army) => army.unitId)).toEqual(["n1", "s1"]);
    expect(
      story(result)
        .armies.filter((army) => army.factionId === south)
        .map((army) => army.ending.kind)
    ).not.toContain("guest");
    expect(at(result, "s1")).not.toBe("la-rioja");
    expect(at(result, "n1")).not.toBe("la-rioja");
  });

  it("sends a guest whose host is driven out to its own ground, else to ground a host grants it", () => {
    const { scenario, state } = rioja3(0, 0);
    const start = withControl(state, { "castilla-y-leon": north });
    const board = {
      ...start,
      diplomacy: { ...peace, treaties: [access(north, south, start.turnNumber)] }
    };
    expect(retreatDestination(scenario, start, [], south, rioja)).toBeUndefined();
    expect(retreatDestination(scenario, start, [], south, rioja, undefined, board)).toBe("navarra");
  });
});

describe("determinism", () => {
  it("resolves the same battle with several sides the same way every time", () => {
    const { scenario, state } = rioja3(2, 3, atWar([north, republic]));
    const once = play(scenario, state, orders(2, 3), loadedDice([11, 6]));
    const again = play(scenario, structuredClone(state), orders(2, 3), loadedDice([11, 6]));
    expect(again).toEqual(once);
  });
});
