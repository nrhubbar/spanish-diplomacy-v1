import { describe, expect, it } from "vitest";
import { planManifest } from "../../main/ai/manifest/plan";
import { airBattleAircraft } from "../../main/engine/air/groundSupport";
import { battleModifiers } from "../../main/engine/d20/modifiers";
import { itemRollModifiers, changedGrade } from "../../main/engine/manifest/effects";
import { manifestTraining } from "../../main/engine/manifest/phases";
import { startDraft } from "../../main/engine/phases/draft";
import { resolveTurn } from "../../main/engine/resolution";
import { entropyRolls } from "../../main/engine/rolls";
import { checkOrders } from "../../main/game/submission";
import { manifestRefusalText } from "../../main/presentation/manifest/items";
import { manifestLines } from "../../main/presentation/report/system/manifest";
import { PackageValidationError } from "../../main/scenarios/loader";
import type {
  FactionId,
  GameState,
  ManifestItem,
  ManifestState,
  RecruitOrder,
  Scenario,
  UnitId
} from "../../main/engine/types";
import { items, load, withManifest } from "./fixture";
import {
  blue,
  item,
  kinds,
  manifest,
  put,
  red,
  refusalCode,
  scenario as base,
  start,
  submissions,
  turn
} from "./helpers";
import type { Json } from "../support/modularFixture";
import { formatList, t } from "../../main/i18n";
import "../../main/i18n/en/manifest";

/** The fixture scenario with some items changed. */
function variant(change: (entry: ManifestItem) => Partial<ManifestItem>, only?: readonly string[]): Scenario {
  return {
    ...base,
    manifest: {
      ...base.manifest!,
      items: base.manifest!.items.map((entry) =>
        only === undefined || only.includes(entry.id) ? { ...entry, ...change(entry) } : entry
      )
    }
  };
}
function entryState(state: GameState, factionId: FactionId, change: object): GameState {
  const m = state.manifest as ManifestState;
  return {
    ...state,
    manifest: { ...m, factions: { ...m.factions, [factionId]: { ...m.factions[factionId]!, ...change } } }
  };
}
const withDone = (state: GameState, factionId: FactionId, ...ids: string[]): GameState =>
  entryState(state, factionId, {
    done: {
      ...state.manifest!.factions[factionId]!.done,
      ...Object.fromEntries(ids.map((id) => [id, { count: 1, turn: 1 }]))
    }
  });
const office = (state: GameState): GameState => ({
  ...state,
  subTerritories: put(state.subTerritories, "west-town-quarter", {
    ...state.subTerritories["west-town-quarter" as never]!,
    buildings: ["barracks", "foreign-office"]
  })
});
const run = (scene: Scenario, state: GameState, orders: Parameters<typeof submissions>[0] = []) =>
  resolveTurn(scene, state, submissions(orders), entropyRolls(new Uint8Array(32).fill(3)));

describe("items that rule each other out never both land", () => {
  const two = office(withDone(start(), red, "drill"));

  it("starting one while the other is active or paused is refused, in the order, the saved set and the reveal", () => {
    const both = [manifest(red, "columns", 0), manifest(red, "militias", 1)];
    expect(
      refusalCode(
        entryState(two, red, { progress: { columns: 1 }, slots: [item("columns"), null] }),
        manifest(red, "militias", 1)
      )
    ).toBe("manifest-rules-out");
    expect(
      refusalCode(entryState(two, red, { progress: { columns: 1 }, slots: [null, null] }), manifest(red, "militias", 1))
    ).toBe("manifest-rules-out");
    const saved = checkOrders(base, two, red, both);
    expect(saved).toEqual({ ok: false, refusal: { by: ["columns"], code: "manifest-rules-out" } });
    const result = turn(two, both);
    expect(
      result.outcomes.some(
        (outcome) => outcome.kind === "manifest-refused" && outcome.refusal.code === "manifest-rules-out"
      )
    ).toBe(true);
    expect(manifestRefusalText(base, { by: [item("columns")], code: "manifest-rules-out" })).toBe(
      t("manifest.refusal.rulesOut", { items: "columns" })
    );
  });

  it("two that were started together finish together: the first in order lands, the other is closed and paid back", () => {
    const racing = entryState(two, red, {
      progress: { columns: 1, militias: 1 },
      slots: [item("columns"), item("militias")]
    });
    const result = turn(racing);
    const done = result.finalState.manifest!.factions[red]!.done;
    expect(Object.keys(done).filter((id) => id === "columns" || id === "militias")).toEqual(["columns"]);
    expect(result.outcomes.find((outcome) => outcome.kind === "manifest-closed")).toMatchObject({
      itemId: "militias",
      refund: { funds: 2 }
    });
    expect(result.finalState.manifest!.factions[red]!.slots).toEqual([null, null]);
  });

  it("a bypass cannot land beside the item that rules it out", () => {
    const bypassing = variant(() => ({ bypass: [{ kind: "turn-at-least", turn: 1 }] }), ["militias"]);
    const working = entryState(two, red, { progress: { columns: 1 }, slots: [item("columns"), null] });
    const first = run(bypassing, working);
    expect(first.finalState.manifest!.factions[red]!.done[item("militias")]).toBeUndefined();
    expect(first.finalState.manifest!.factions[red]!.done[item("columns")]).toBeDefined();
    const later = run(bypassing, { ...first.finalState, turnNumber: 3 });
    expect(later.finalState.manifest!.factions[red]!.done[item("militias")]).toBeUndefined();
  });

  it("a bypass that lands closes the item under way, and pays it back", () => {
    // Only militias lists columns as ruling it out, so columns may be bypassed while militias is under way.
    const bypassing = variant(() => ({ bypass: [{ kind: "turn-at-least", turn: 1 }], excludedBy: [] }), ["columns"]);
    const working = entryState(two, red, { progress: { militias: 0 }, slots: [item("militias"), null] });
    const result = run(bypassing, working);
    const done = result.finalState.manifest!.factions[red]!.done;
    expect(done[item("columns")]).toMatchObject({ bypassed: true });
    expect(done[item("militias")]).toBeUndefined();
    expect(result.outcomes.find((outcome) => outcome.kind === "manifest-closed")).toMatchObject({
      itemId: "militias",
      by: ["columns"]
    });
  });

  it("an item closed beside it gains no progress", () => {
    const closed = entryState(two, red, {
      done: { drill: { count: 1, turn: 1 }, militias: { count: 1, turn: 1 } },
      progress: { columns: 1 },
      slots: [item("columns"), null]
    });
    const result = turn(closed);
    expect(
      result.outcomes.some((outcome) => outcome.kind === "manifest-progressed" && outcome.itemId === "columns")
    ).toBe(false);
    expect(result.finalState.manifest!.factions[red]!.progress[item("columns")]).toBeUndefined();
  });

  it("moving an active item to the other slot has its own wording", () => {
    const working = office(entryState(start(), red, { progress: { loan: 0 }, slots: [item("loan"), null] }));
    const refusal = { code: "manifest-in-other-slot" as const, slot: 0 };
    expect(refusalCode(working, manifest(red, "loan", 1))).toBe("manifest-in-other-slot");
    expect(refusalCode(working, manifest(red, "loan", 0))).toBe("manifest-already-active");
    expect(manifestRefusalText(base, refusal)).toBe(t("manifest.refusal.inOtherSlot"));
  });
});

describe("the computer player's Manifest spending", () => {
  const context = (state: GameState, scene: Scenario = base, faction: FactionId = red) => ({
    factionId: faction,
    memory: {},
    planned: [],
    random: () => 0,
    scenario: scene,
    state
  });
  const allDone = (state: GameState): GameState =>
    withDone(
      state,
      red,
      ...base
        .manifest!.items.filter(
          (entry) => entry.kind !== "repeatable" && (entry.factions === undefined || entry.factions.includes(red))
        )
        .map((entry) => entry.id)
    );

  it("takes a repeatable item last: never while another is open, and only once nothing else is", () => {
    expect(
      planManifest(
        context(
          start(),
          variant(() => ({}), [])
        )
      ).map((order) => order.itemId)
    ).not.toContain("loan");
    const planWithLoan = {
      ...base,
      manifest: { ...base.manifest!, plans: [{ factionId: red, id: "p", items: [item("loan"), item("drill")] }] }
    };
    expect(planManifest(context(start(), planWithLoan))).toMatchObject([{ itemId: "drill" }]);
    // The slot is free, only the repeatable is open, and it is affordable: take it.
    const rest = variant((entry) => (entry.id === "loan" ? {} : { requires: [{ kind: "turn-at-least", turn: 99 }] }));
    expect(planManifest(context(start(), rest)).map((order) => order.itemId)).toEqual(["loan"]);
    expect(planManifest(context(allDone(start())))).toMatchObject([{ itemId: "loan" }]);
  });

  it("does not start what would leave next turn's upkeep short", () => {
    const fed = {
      ...base,
      unitTypes: base.unitTypes.map((type) =>
        type.id === ("foot" as never) ? { ...type, upkeep: { funds: 2 } as never } : type
      ),
      upkeep: { maxLossShare: 0.5, minStrengthShare: 0.1 }
    } as unknown as Scenario;
    const fedIndex = {
      ...fed,
      index: { ...fed.index, unitTypes: new Map(fed.unitTypes.map((type) => [type.id, type])) }
    };
    const thin = { ...start(), treasuries: put(start().treasuries, red, { funds: 3, manpower: 0 }) };
    expect(planManifest(context(thin, base))).not.toEqual([]);
    expect(
      planManifest(context(thin, fedIndex)).filter(
        (order) => base.manifest!.items.find((entry) => entry.id === order.itemId)?.cost["funds" as never]
      )
    ).toEqual([]);
  });

  it("plans after the army and the works, so items take what they leave", async () => {
    const { generateComputerSubmission } = await import("../../main/ai/computerPlayer");
    const orders = generateComputerSubmission(base, start(), red, () => 0.3).orders;
    const last = orders.map((order) => order.kind).lastIndexOf("manifest");
    expect(last).toBe(orders.length - 1);
  });

  it("gives up a slot whose item cannot land", () => {
    const stuck = entryState(start(), red, { progress: { volunteers: 1 }, slots: [item("volunteers"), null] });
    const lost = {
      ...stuck,
      subTerritories: Object.fromEntries(
        Object.entries(stuck.subTerritories).map(([id, site]) => [
          id,
          id.startsWith("west-") ? { ...site, holder: blue } : site
        ])
      ) as never,
      control: put(stuck.control, "westfold", { kind: "controlled", factionId: blue }),
      units: Object.fromEntries(Object.entries(stuck.units).filter(([, unit]) => unit.territoryId !== "westfold"))
    };
    const [order] = planManifest(context(lost));
    expect(order).toMatchObject({ slot: 0 });
    expect(order?.itemId).not.toBe("volunteers");
  });

  it("drops the item with least progress for a setback", () => {
    const rich = office(
      entryState(start(), red, { progress: { volunteers: 1, loan: 0 }, slots: [item("volunteers"), item("loan")] })
    );
    const threatened = {
      ...rich,
      units: put(rich.units, "blue-marines", { ...rich.units["blue-marines" as UnitId]!, territoryId: "highlands" }),
      fought: [[red, blue]]
    } as GameState;
    expect(planManifest(context(threatened))).toMatchObject([{ itemId: "home-defence", slot: 1 }]);
  });
});

describe("the sides of a battle count an item once", () => {
  const fighters = (ids: readonly string[]) =>
    ids.map((id) => ({
      factionId: red,
      fatigue: 0,
      id: id as UnitId,
      morale: { demoralized: false, quietTurns: 0 },
      strength: 10,
      territoryId: "westfold" as never
    }));
  const side = (role: "attack" | "defence", ids: readonly string[] = []) => ({
    role,
    side: { armies: [], value: 0 },
    units: fighters(ids)
  });

  it("allied defenders holding the same item do not stack", () => {
    const state = withDone(start(), blue, "radios");
    const allied = {
      ...state,
      manifest: {
        ...state.manifest!,
        factions: put(state.manifest!.factions, "green", {
          done: { radios: { count: 1, turn: 1 } },
          progress: {},
          slots: [null, null]
        })
      }
    } as GameState;
    const mods = battleModifiers(
      base,
      allied,
      undefined,
      {
        attackerFactionId: red,
        defenderFactionIds: [blue, "green" as FactionId],
        diggingIn: false,
        territoryId: "harbor" as never
      },
      side("attack"),
      side("defence")
    ).filter((modifier) => modifier.kind === "item");
    expect(mods).toHaveLength(1);
    expect(mods[0]).toMatchObject({ roll: -1 });
  });

  it("a general of another faction does not carry the item", () => {
    const holder = withDone(start(), blue, "staff-college");
    const own = itemRollModifiers(base, holder, blue, "defence", undefined, ["red-staff" as UnitId]);
    expect(own).toEqual([]);
    const ownGeneral = {
      ...holder,
      units: put(holder.units, "red-staff", { ...holder.units["red-staff" as UnitId]!, factionId: blue })
    } as GameState;
    expect(itemRollModifiers(base, ownGeneral, blue, "defence", undefined, ["red-staff" as UnitId])).toHaveLength(1);
  });

  it("a grade change applies once however many factions hold it", () => {
    const state = withDone(withDone(start(), red, "infiltration"), blue, "infiltration");
    const row = { demoralized: "none" as const, lossPercent: 10 };
    expect(changedGrade(base, state, [red, blue], "attacker", "attack-checked", row)).toMatchObject({
      effect: { lossPercent: 5 }
    });
  });
});

describe("unlocks", () => {
  const tank = (factionId: FactionId): RecruitOrder => ({
    factionId,
    kind: "recruit",
    territoryId: (factionId === red ? "westfold" : "harbor") as never,
    unitTypeId: "tank" as never
  });
  const onlyRed = variant(() => ({ factions: [red], kind: "unique" as const, tradeable: false }), ["tank-doctrine"]);

  it("lock a type only for the factions that have an item unlocking it", () => {
    expect(
      resolveTurn(onlyRed, start(), submissions([tank(blue)]), entropyRolls(new Uint8Array(32))).outcomes.some(
        (outcome) => outcome.kind === "training-started"
      )
    ).toBe(true);
    const locked = resolveTurn(onlyRed, start(), submissions([tank(red)]), entropyRolls(new Uint8Array(32)));
    expect(locked.outcomes.some((outcome) => outcome.kind === "rejected-order")).toBe(true);
  });

  it("a bypassed unlock item still unlocks, and gives no standing effect", () => {
    const bypassed = entryState(start(), red, {
      done: {
        "tank-doctrine": { bypassed: true, count: 1, turn: 1 },
        infiltration: { bypassed: true, count: 1, turn: 1 }
      }
    });
    expect(refusalCode(bypassed, tank(red))).toBeUndefined();
    expect(
      changedGrade(base, bypassed, [red], "attacker", "attack-checked", { demoralized: "none", lossPercent: 10 })
    ).toBeUndefined();
  });
});

describe("air rolls", () => {
  const patrolling = (scene: Scenario): Scenario => ({
    ...scene,
    unitTypes: scene.unitTypes.map((type) =>
      type.id === ("wing" as never) ? { ...type, air: { missions: ["patrol", "support"] as never, range: 2 } } : type
    ),
    index: {
      ...scene.index,
      unitTypes: new Map(
        scene.unitTypes.map((type) => [
          type.id,
          type.id === ("wing" as never)
            ? { ...type, air: { missions: ["patrol", "support"] as never, range: 2 } }
            : type
        ])
      )
    }
  });
  it("an item adds to each fighter's air battle roll, and to nothing that cannot patrol", () => {
    const scene = patrolling(
      variant(() => ({ effects: [{ kind: "roll-modifier" as const, role: "air" as const, roll: 1 }] }), ["drill"])
    );
    const state = withDone(start(), red, "drill");
    const order = {
      factionId: red,
      kind: "air-mission" as const,
      mission: { kind: "patrol" as const, territoryId: "westfold" as never },
      unitId: "red-wing" as UnitId
    };
    const fighterState = {
      ...state,
      raised: put(state.raised, "red-wing", { factionId: red, fullStrength: 10, id: "red-wing", type: "wing" })
    } as GameState;
    const withItem = airBattleAircraft(scene, fighterState.raised, order, fighterState);
    const without = airBattleAircraft(scene, fighterState.raised, order, start());
    expect(withItem?.airRoll).toBe((without?.airRoll ?? 0) + 1);
    // The base scenario's wing flies no Patrol, so it is no fighter.
    expect(airBattleAircraft(base, fighterState.raised, order, fighterState)?.airRoll).toBe(0);
  });
});

describe("tie rolls, aid rolls, plans and reports", () => {
  it("a tied roll is rolled again between the tied sides, and the report shows the deciding round", () => {
    const both = entryState(
      entryState(start(), red, { progress: { condor: 1 }, slots: [item("condor"), null] }),
      blue,
      { progress: { condor: 1 }, slots: [item("condor"), null] }
    );
    const draws = [0.5, 0.5, 0.1, 0.9];
    let index = 0;
    const draft = startDraft({
      dice: () => () => 0.5,
      scenario: base,
      start: both,
      streams: () => () => draws[index++] ?? 0.5,
      submissions: submissions([])
    });
    const after = manifestTraining(draft);
    const tie = after.events.find((event) => event.kind === "manifest-tie");
    expect(tie).toMatchObject({
      winnerFactionId: blue,
      rolls: [
        { die: 3, factionId: red },
        { die: 19, factionId: blue }
      ]
    });
    expect(index).toBe(4);
  });

  it("the aid roll takes one off at the bottom of the table and adds one at the top", () => {
    const aided = (die: number) => {
      const working = entryState(start(), red, { progress: { volunteers: 1 }, slots: [item("volunteers"), null] });
      const draft = startDraft({
        dice: () => () => 0.5,
        scenario: base,
        start: working,
        streams: () => () => (die - 0.5) / 20,
        submissions: submissions([])
      });
      const events = manifestTraining(draft).events;
      return events.find((event) => event.kind === "manifest-granted");
    };
    expect(aided(2)).toMatchObject({ unitIds: expect.arrayContaining([expect.any(String)]) });
    const count = (die: number): number => {
      const granted = aided(die);
      return granted?.kind === "manifest-granted" ? granted.unitIds.length : -1;
    };
    expect([count(2), count(10), count(19)]).toEqual([1, 2, 3]);
  });

  it("a faction whose plans all conflict with its history falls back to all of them", () => {
    const history = entryState(start(), red, {
      done: { drill: { count: 1, turn: 1 }, columns: { count: 1, turn: 1 }, militias: { count: 1, turn: 1 } }
    });
    const plans = base.manifest!.plans.filter((plan) => plan.factionId === red);
    expect(plans.length).toBe(2);
    expect(
      planManifest({ factionId: red, memory: {}, planned: [], random: () => 0, scenario: base, state: history })
    ).toBeDefined();
  });

  it("the reports say plainly that a price comes back", () => {
    const lost = manifestLines["manifest-lost"](
      {
        factionId: red,
        itemId: item("condor"),
        kind: "manifest-lost",
        refund: { funds: 4 } as never,
        winnerFactionId: blue
      },
      { scenario: base }
    );
    expect(lost).toMatch(/paid back 4/u);
  });
});

describe("loader checks of the review", () => {
  const issues = (document: Json): string => {
    try {
      load(document);
      return "";
    } catch (error) {
      if (error instanceof PackageValidationError) return error.issues.join("\n");
      throw error;
    }
  };
  const find = (block: Json, id: string): Json => items(block).find((entry) => entry["id"] === id) as Json;
  const leaf = (type: string, data?: Json): Json =>
    data === undefined ? { "@type": type } : { "@type": type, "@data": data };

  it("refuses an unlocked requirement no item of the faction can satisfy", () => {
    expect(
      issues(
        withManifest((block) => {
          find(block, "drill")["requires"] = [leaf("unlocked", { unitTypeId: "foot" })];
        })
      )
    ).toContain("no item of"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issues(
        withManifest((block) => {
          find(block, "drill")["requires"] = [leaf("unlocked", { unitTypeId: "tank" })];
        })
      )
    ).toBe("");
  });

  it("refuses a has-building nobody can hold or build", () => {
    expect(
      issues(
        withManifest((block) => {
          find(block, "drill")["requires"] = [leaf("has-building", { buildingId: "foreign-office" })];
        })
      )
    ).toBe("");
    const doc = withManifest((block) => {
      find(block, "drill")["requires"] = [leaf("has-building", { buildingId: "palace" })];
    });
    (doc["subTerritories"] as Json[]).forEach((sub) => {
      sub["buildable"] = (sub["buildable"] as string[]).filter((id) => id !== "palace");
      sub["buildings"] = [];
    });
    expect(issues(doc)).toContain("nobody can hold or build"); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("refuses a turn window that closes before it opens", () => {
    expect(
      issues(
        withManifest((block) => {
          find(block, "drill")["requires"] = [leaf("turn-at-least", { turn: 6 }), leaf("turn-at-most", { turn: 3 })];
        })
      )
    ).toContain(formatList([t("manifest.need.turnAtLeast", { turn: 6 }), t("manifest.need.turnAtMost", { turn: 3 })]));
  });

  it("refuses a plan with both sides of an exclusion", () => {
    expect(
      issues(
        withManifest((block) => {
          ((block["plans"] as Json[])[0] as Json)["items"] = ["drill", "columns", "militias"];
        })
      )
    ).toContain("rule each other out"); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("refuses a setback item for a faction with no seat", () => {
    const doc = withManifest(() => undefined);
    delete (doc["factions"] as Json[])[0]!["seatTerritoryId"];
    expect(issues(doc)).toContain('"home-defence" needs "red" to name a seatTerritoryId'); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("refuses a granted building that cannot stand there, or in a territory with no sub-territories", () => {
    expect(
      issues(
        withManifest((block) => {
          find(block, "home-defence")["effects"] = [
            leaf("grant-building", { buildingId: "barracks", at: ["isle", "lowlands"] })
          ];
        })
      )
    ).toBe("");
    const nowhere = withManifest((block) => {
      find(block, "home-defence")["effects"] = [
        leaf("grant-building", { buildingId: "foreign-office", at: ["highlands"] })
      ];
    });
    expect(issues(nowhere)).toContain("may not stand in any"); // wording-ok: author or tool message, fixture or id, not player wording
    const bare = manifestWithoutSubs();
    expect(bare).toContain("unknown place");
  });

  function manifestWithoutSubs(): string {
    const doc = withManifest((block) => {
      find(block, "home-defence")["effects"] = [
        leaf("grant-building", { buildingId: "barracks", at: ["westfold", "ghostland"] })
      ];
    });
    return issues(doc);
  }

  it("grants a building only where it may stand", () => {
    const palace = variant(
      () => ({ effects: [{ kind: "grant-building" as const, buildingId: "palace" as never, at: ["westfold"] }] }),
      ["home-defence"]
    );
    const threatened: GameState = {
      ...start(),
      units: put(start().units, "blue-marines", {
        ...start().units["blue-marines" as UnitId]!,
        territoryId: "highlands"
      }),
      fought: [[red, blue]]
    };
    const result = run(palace, threatened, [manifest(red, "home-defence")]);
    expect(result.finalState.subTerritories["west-town-quarter" as never]?.buildings).toContain("palace");
    expect(result.finalState.subTerritories["west-hills" as never]?.buildings).not.toContain("palace");
  });
});

describe("what a repeated check costs", () => {
  it("lists every kind of outcome in the report", () => {
    expect(kinds(turn(start(), [manifest(red, "drill")]).outcomes)).toContain("manifest-completed");
  });
});
