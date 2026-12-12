import { describe, expect, it } from "vitest";
import { createDraft } from "../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../main/engine/diplomacy/state";
import { conditionMet, unlockedTypes } from "../../main/engine/manifest/conditions";
import { standing } from "../../main/engine/manifest/effects";
import { entryOf, isDone } from "../../main/engine/manifest/items";
import { itemStatus } from "../../main/engine/manifest/status";
import { initialGameState } from "../../main/engine/resolution";
import { outcomesFor, viewFor } from "../../main/engine/visibility";
import type {
  Clause,
  DiplomacyRefusal,
  DoneItem,
  FactionId,
  GameState,
  ItemId,
  ManifestItem,
  Scenario
} from "../../main/engine/types";
import { diplomacyLines } from "../../main/presentation/report/system/diplomacy";
import { createScenarioRegistry } from "../../main/scenarios/registry";
import { builtInSources } from "../../main/scenarios/builtInSources";
import { load } from "../manifest/fixture";
import { body, rules, signed, treasuryOf, turn } from "./fixture";
import { t } from "../../main/i18n";
import "../../main/i18n/en/diplomacy";

const red = "red" as FactionId;
const blue = "blue" as FactionId;
const id = (name: string): ItemId => name as ItemId;

/** The tiny manifest fixture with a diplomacy block; `change` may reshape its items. */
function world(change: (items: readonly ManifestItem[]) => readonly ManifestItem[] = (items) => items): Scenario {
  const base = load();
  const manifest = base.manifest as NonNullable<Scenario["manifest"]>;
  return { ...base, diplomacy: rules, manifest: { ...manifest, items: change(manifest.items) } };
}

const scene = world();
const give = (from: FactionId, to: FactionId, itemId: string, extra: Partial<Clause> = {}): Clause =>
  ({ from, itemId, to, type: "give-item", ...extra }) as Clause;

/** The state with finished items written in for a faction. */
function holding(
  state: GameState,
  factionId: FactionId,
  done: Record<string, Partial<DoneItem>>,
  extra: { progress?: Record<string, number>; slots?: (string | null)[] } = {}
): GameState {
  const manifest = state.manifest as NonNullable<GameState["manifest"]>;
  const entry = entryOf(state, factionId);
  const finished = Object.fromEntries(
    Object.entries(done).map(([name, record]) => [name, { count: 1, turn: 0, ...record }])
  );
  const slots = extra.slots === undefined ? entry.slots : extra.slots.map((slot) => (slot === null ? null : id(slot)));
  return {
    ...state,
    manifest: {
      ...manifest,
      factions: {
        ...manifest.factions,
        [factionId]: {
          done: { ...entry.done, ...finished },
          progress: { ...entry.progress, ...(extra.progress ?? {}) },
          slots
        }
      }
    }
  };
}

const board = (scenario: Scenario = scene): GameState =>
  holding(initialGameState(scenario), red, { radios: {}, "tank-doctrine": {} });

function refusal(
  scenario: Scenario,
  state: GameState,
  clauses: Clause[],
  sender = red,
  parties = [red, blue]
): DiplomacyRefusal["code"] | "accepted" {
  const result = createDraft(scenario, state, sender, body(parties, clauses));
  return result.ok ? "accepted" : result.refusal.code;
}

describe("give-item at draft time", () => {
  it("accepts a finished, tradeable, common item the giver holds", () => {
    expect(refusal(scene, board(), [give(red, blue, "radios")])).toBe("accepted");
  });

  it("refuses what is not tradeable (unknown, unique, common but not flagged), the same side, and a missing manifest", () => {
    const state = holding(board(), red, { drill: {}, "anti-tank": {} });
    expect(refusal(scene, state, [give(red, blue, "no-such")])).toBe("item-not-tradeable");
    expect(refusal(scene, state, [give(red, blue, "drill")])).toBe("item-not-tradeable");
    expect(refusal(scene, state, [give(red, blue, "anti-tank")])).toBe("item-not-tradeable");
    expect(refusal(scene, state, [give(red, red, "radios")])).toBe("clause-same-side");
    const none = { ...scene, manifest: undefined } as unknown as Scenario;
    expect(refusal(none, state, [give(red, blue, "radios")])).toBe("item-not-tradeable");
  });

  it("refuses an item the giver is still building, has not started, or only has by a bypass", () => {
    const building = holding(initialGameState(scene), red, {}, { progress: { radios: 0 }, slots: ["radios", null] });
    expect(refusal(scene, building, [give(red, blue, "radios")])).toBe("item-not-held");
    expect(refusal(scene, initialGameState(scene), [give(red, blue, "radios")])).toBe("item-not-held");
    expect(
      refusal(scene, holding(initialGameState(scene), red, { radios: { bypassed: true } }), [give(red, blue, "radios")])
    ).toBe("item-not-held");
  });

  it("refuses an item the receiver has, or is closed from, or that is not its own", () => {
    expect(refusal(scene, holding(board(), blue, { radios: {} }), [give(red, blue, "radios")])).toBe(
      "item-already-held"
    );
    const closing = world((items) =>
      items.map((item) => (item.id === id("radios") ? { ...item, excludedBy: [id("drill")] } : item))
    );
    expect(refusal(closing, holding(board(closing), blue, { drill: {} }), [give(red, blue, "radios")])).toBe(
      "item-closed"
    );
    const narrow = world((items) =>
      items.map((item) => (item.id === id("radios") ? { ...item, factions: [red] } : item))
    );
    expect(refusal(narrow, board(narrow), [give(red, blue, "radios")])).toBe("item-not-for-receiver");
  });

  it("refuses one item named twice in a treaty, for the same receiver, from any giver", () => {
    const state = holding(board(), blue, { radios: {} });
    expect(refusal(scene, board(), [give(red, blue, "radios"), give(red, blue, "radios")])).toBe("duplicate-clause");
    expect(refusal(scene, state, [give(red, blue, "radios"), give(blue, red, "radios")])).toBe("item-already-held");
    expect(refusal(scene, board(), [give(red, blue, "radios"), give(red, blue, "tank-doctrine")])).toBe("accepted");
  });

  it("answers the same whatever the receiver is secretly building or holding in its slots", () => {
    const quiet = refusal(scene, board(), [give(red, blue, "radios")]);
    const busy = holding(
      board(),
      blue,
      {},
      { progress: { radios: 0, infiltration: 0 }, slots: ["radios", "infiltration"] }
    );
    expect(refusal(scene, busy, [give(red, blue, "radios")])).toBe(quiet);
    // A giver asked on another side's behalf is judged on what is public: finished items only.
    const rivalBuilding = holding(
      initialGameState(scene),
      blue,
      {},
      { progress: { radios: 0 }, slots: ["radios", null] }
    );
    expect(refusal(scene, rivalBuilding, [give(blue, red, "radios")], red)).toBe("item-not-held");
    expect(refusal(scene, initialGameState(scene), [give(blue, red, "radios")], red)).toBe("item-not-held");
  });
});

describe("give-item at reveal", () => {
  const given = (state = board(), scenario = scene) =>
    turn(scenario, signed(scenario, state, red, body([red, blue], [give(red, blue, "radios")])));

  it("lands the item for the receiver, marked traded with its giver and the turn, and the giver keeps it", () => {
    const state = board();
    const result = given(state);
    expect(entryOf(result.finalState, blue).done[id("radios")]).toEqual({ count: 1, from: red, traded: true, turn: 1 });
    expect(entryOf(result.finalState, red).done[id("radios")]).toEqual(entryOf(state, red).done[id("radios")]);
    expect(result.outcomes).toContainEqual({
      from: red,
      itemId: "radios",
      kind: "treaty-item",
      to: blue,
      treatyId: "red-t1"
    });
    expect(standing(scene, state, blue, "roll-modifier")).toEqual([]);
    expect(standing(scene, result.finalState, blue, "roll-modifier")).toHaveLength(1);
  });

  it("keeps what the receiver still owes for its own finished items", () => {
    const state = board();
    const manifest = state.manifest as NonNullable<GameState["manifest"]>;
    const owing = [{ itemId: id("drill"), resources: { funds: 1 } as never, turnsLeft: 2 }];
    const owed = {
      ...state,
      manifest: { ...manifest, factions: { ...manifest.factions, [blue]: { ...entryOf(state, blue), owing } } }
    };
    // One payment falls due in the same turn, so one is left.
    expect(entryOf(given(owed).finalState, blue).owing).toEqual([{ ...owing[0], turnsLeft: 1 }]);
  });

  it("gives unit unlocks, and satisfies item-done conditions of other items", () => {
    const result = turn(scene, signed(scene, board(), red, body([red, blue], [give(red, blue, "tank-doctrine")])));
    expect(unlockedTypes(scene, result.finalState, blue).has("tank" as never)).toBe(true);
    const infiltration = turn(
      scene,
      signed(
        scene,
        holding(board(), red, { infiltration: {} }),
        red,
        body([red, blue], [give(red, blue, "infiltration")])
      )
    );
    expect(
      conditionMet(scene, infiltration.finalState, blue, { kind: "item-done", itemId: id("infiltration") } as never)
    ).toBe(true);
    expect(isDone(infiltration.finalState, blue, id("infiltration"))).toBe(true);
  });

  it("counts as done though the receiver cannot meet its requirements, as a bypass does", () => {
    const needy = world((items) =>
      items.map((item) =>
        item.id === id("radios") ? { ...item, requires: [{ kind: "turn-at-least", turn: 9 }] } : item
      )
    );
    const result = given(board(needy), needy);
    expect(isDone(result.finalState, blue, id("radios"))).toBe(true);
    expect(
      itemStatus(
        needy,
        result.finalState,
        blue,
        needy.manifest!.items.find((item) => item.id === id("radios"))!
      )
    ).toEqual({ state: "done" });
  });

  it("fails the treaty cleanly when the receiver got the item meanwhile, and no longer lands twice", () => {
    const pending = signed(scene, board(), red, body([red, blue], [give(red, blue, "radios")]));
    const result = turn(scene, {
      ...pending,
      manifest: holding(pending, blue, { radios: {} }).manifest as NonNullable<GameState["manifest"]>
    });
    expect(result.outcomes).toContainEqual(
      expect.objectContaining({
        kind: "treaty-failed",
        reason: { code: "no-longer-valid", refusal: { code: "item-already-held" } }
      })
    );
    expect(entryOf(result.finalState, blue).done[id("radios")]?.traded).toBeUndefined();
  });

  it("fails the treaty when the giver no longer has the item (it cannot be lost today, so a state is forced)", () => {
    const signedState = signed(scene, board(), red, body([red, blue], [give(red, blue, "radios")]));
    const lost = holding(signedState, red, {});
    const without = {
      ...lost,
      manifest: {
        ...lost.manifest!,
        factions: { ...lost.manifest!.factions, [red]: { ...entryOf(lost, red), done: {} } }
      }
    } as GameState;
    expect(turn(scene, without).outcomes).toContainEqual(
      expect.objectContaining({
        kind: "treaty-failed",
        reason: { code: "no-longer-valid", refusal: { code: "item-not-held" } }
      })
    );
  });

  it("lets two treaties of one reveal give the same item to one receiver: the first lands, the second fails", () => {
    const first = signed(scene, board(), red, body([red, blue], [give(red, blue, "radios")]));
    const both = signed(
      scene,
      first,
      red,
      body([red, blue], [give(red, blue, "radios"), give(red, blue, "tank-doctrine")])
    );
    const result = turn(scene, both);
    expect(result.outcomes.filter((outcome) => outcome.kind === "treaty-item")).toHaveLength(1);
    expect(result.outcomes.filter((outcome) => outcome.kind === "treaty-failed")).toHaveLength(1);
    expect(diplomacyOf(result.finalState).treaties).toHaveLength(1);
  });

  it("frees a slot the receiver was using for the item and pays its price back", () => {
    const slow = world((items) =>
      items.map((item) => (item.id === id("radios") ? { ...item, cost: { funds: 3 }, turns: 3 } : item))
    );
    const working = holding(board(slow), blue, {}, { progress: { radios: 1 }, slots: ["radios", null] });
    const result = given(working, slow);
    const entry = entryOf(result.finalState, blue);
    expect(entry.done[id("radios")]?.traded).toBe(true);
    expect(entry.slots).toEqual([null, null]);
    expect(entry.progress[id("radios")]).toBeUndefined();
    const idle = given(board(slow), slow);
    expect(treasuryOf(result.finalState, blue)).toBe(treasuryOf(idle.finalState, blue) + 3);
  });

  it("lands nothing, and charges nothing, when the receiver finishes the item or a rival of it that same turn", () => {
    const rivals = world((items) =>
      items.map((item) =>
        item.id === id("radios")
          ? { ...item, excludedBy: [id("infiltration")] }
          : item.id === id("infiltration")
            ? { ...item, excludedBy: [id("radios")], turns: 1 }
            : item
      )
    );
    const working = holding(board(rivals), blue, {}, { progress: { infiltration: 0 }, slots: ["infiltration", null] });
    const result = given(working, rivals);
    expect(isDone(result.finalState, blue, id("infiltration"))).toBe(true);
    expect(isDone(result.finalState, blue, id("radios"))).toBe(false);
    const own = given(holding(board(), blue, {}, { progress: { radios: 0 }, slots: ["radios", null] }));
    expect(entryOf(own.finalState, blue).done[id("radios")]?.traded).toBeUndefined();
    expect(isDone(own.finalState, blue, id("radios"))).toBe(true);
  });

  it("is deterministic and small", () => {
    const one = JSON.stringify(given().finalState);
    expect(JSON.stringify(given().finalState)).toBe(one);
    expect(JSON.stringify({ count: 1, from: "united-kingdom", traded: true, turn: 30 }).length).toBeLessThan(60);
  });

  it("runs on a saved game that still carries the old stand-in ledger", () => {
    const old = {
      ...board(),
      diplomacy: { drafts: [], items: { [red]: ["radios"] }, next: {}, treaties: [] }
    } as unknown as GameState;
    expect(entryOf(given(old).finalState, blue).done[id("radios")]?.traded).toBe(true);
  });
});

describe("what seats see", () => {
  const result = turn(scene, signed(scene, board(), red, body([red, blue], [give(red, blue, "radios")])));
  const line = (viewer: FactionId | undefined) =>
    outcomesFor(scene, result.finalState, result.outcomes, viewer)
      .filter((outcome) => outcome.kind === "treaty-item")
      .map((outcome) =>
        diplomacyLines["treaty-item"](outcome as never, {
          scenario: scene,
          ...(viewer === undefined ? {} : { viewer })
        })
      );

  it("writes one line for the receiver and one for the giver", () => {
    expect(line(blue)).toEqual([t("diplomacy.itemGot", { from: "Red League", item: "radios" })]);
    expect(line(red)).toEqual([t("diplomacy.itemGave", { item: "radios", to: "Blue Union" })]);
    expect(
      diplomacyLines["treaty-item"](result.outcomes.find((outcome) => outcome.kind === "treaty-item") as never, {
        scenario: scene
      })
    ).toBe(t("diplomacy.item", { from: "Red League", item: "radios", to: "Blue Union" }));
  });

  it("shows how an item came to its owner only, and finished items to everyone", () => {
    const owner = viewFor(scene, result.finalState, blue).manifest!.factions[blue]!.done[id("radios")];
    expect(owner).toEqual({ count: 1, from: red, traded: true, turn: 1 });
    for (const viewer of [red, undefined])
      expect(viewFor(scene, result.finalState, viewer).manifest!.factions[blue]!.done[id("radios")]).toEqual({
        count: 1,
        turn: 1
      });
  });
});

describe("in the shipped scenarios", () => {
  const registry = createScenarioRegistry(builtInSources);
  const spain = registry.require("spanish-civil-war-1936" as never).scenario;
  const republic = "republic" as FactionId;
  const north = "north" as FactionId;
  const south = "south" as FactionId;

  it("passes a traded item on once more, and an item whose requirements the receiver lacks lands anyway", () => {
    let state = holding(initialGameState(spain), republic, { "anti-tank-guns": {}, "field-radios": {} });
    state = turn(
      spain,
      signed(
        spain,
        state,
        republic,
        body([republic, north], [give(republic, north, "anti-tank-guns"), give(republic, north, "field-radios")])
      )
    ).finalState;
    expect(entryOf(state, north).done[id("anti-tank-guns")]).toMatchObject({ from: republic, traded: true });
    expect(isDone(state, north, id("infiltration-tactics"))).toBe(false);
    const again = turn(
      spain,
      signed(spain, { ...state, turnNumber: 2 }, north, body([north, south], [give(north, south, "field-radios")]))
    );
    expect(entryOf(again.finalState, south).done[id("field-radios")]).toMatchObject({
      from: north,
      traded: true,
      turn: 2
    });
    const giver = entryOf(again.finalState, north).done[id("field-radios")];
    expect(giver?.from).toBe(republic);
  });

  it("makes exactly the common items flagged tradeable giveable", () => {
    const ids = spain.manifest!.items.filter((item) => item.kind === "common" && item.tradeable).map((item) => item.id);
    expect(ids).toHaveLength(6);
    for (const item of spain.manifest!.items) {
      const state = holding(initialGameState(spain), republic, { [item.id]: {} });
      const code = refusal(spain, state, [give(republic, north, item.id)], republic, [republic, north]);
      expect(code === "accepted" || code === "item-not-for-receiver", item.id).toBe(
        ids.includes(item.id) || code === "item-not-for-receiver"
      );
      if (!ids.includes(item.id)) expect(code).toBe("item-not-tradeable");
    }
  });
});
