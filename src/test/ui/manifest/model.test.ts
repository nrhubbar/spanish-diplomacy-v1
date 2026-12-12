// @vitest-environment jsdom
// manifest-ui: the model the screen draws (marks, slots, branches), its layout and first view, the keys' moves and the words.
import { describe, expect, it } from "vitest";
import {
  layoutOf,
  nextOptions,
  NODE_HEIGHT,
  NODE_WIDTH,
  startViewport,
  START_ZOOM,
  wholeViewport,
  centredOn
} from "../../../main/presentation/screens/manifest/layout";
import { manifestModel, type ManifestModel } from "../../../main/presentation/screens/manifest/model";
import { neighbour } from "../../../main/presentation/screens/manifest/navigate";
import { markWord, spoken, stateLine } from "../../../main/presentation/screens/manifest/words";
import type { GameState, ManifestOrder } from "../../../main/engine/types";
import { blue, front, item, red, started, withEntry } from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/manifestScreen";

const order = (id: string, slot = 0): ManifestOrder => ({ factionId: red, itemId: item(id), kind: "manifest", slot });
const modelOf = (state: GameState = started(), ordered: readonly ManifestOrder[] = [], side = red): ManifestModel =>
  manifestModel(front, state, side, ordered)!;
const mark = (model: ManifestModel, id: string): string => model.byId.get(item(id))!.mark;

describe("the Manifest model", () => {
  it("is absent without a Manifest block", () => {
    expect(manifestModel({ ...front, manifest: undefined } as never, started(), red, [])).toBeUndefined();
  });

  it("holds only the side's items, in branches that have some", () => {
    const model = modelOf();
    expect(model.nodes.map((node) => node.id)).toContain(item("drill"));
    expect(model.nodes.map((node) => node.id)).not.toContain(item("depot-works"));
    expect(model.lanes.map((lane) => lane.name)).toEqual(["Army", "State", "Common technology", "Foreign aid"]);
    expect(modelOf(started(), [], blue).lanes.map((lane) => lane.name)).toEqual([
      "Army",
      "State",
      "Common technology",
      "Foreign aid"
    ]);
  });

  it("marks every state, and the paused and planned ones this turn's orders make", () => {
    const base = withEntry(started(), {
      done: { drill: { count: 1, turn: 1 } },
      progress: { columns: 1, militias: 1 },
      slots: [item("columns"), null]
    });
    const model = modelOf(base);
    expect(mark(model, "drill")).toBe("done");
    expect(mark(model, "columns")).toBe("active");
    expect(mark(model, "militias")).toBe("locked");
    expect(
      mark(
        modelOf(withEntry(started(), { done: { drill: { count: 1, turn: 1 }, columns: { count: 1, turn: 3 } } })),
        "militias"
      )
    ).toBe("closed");
    expect(mark(model, "anti-tank")).toBe("locked");
    expect(mark(model, "volunteers")).toBe("open");
    expect(mark(model, "infiltration")).toBe("open");
    // Switching to Staff college... is refused; a plain open item displaces the one in the slot.
    const switched = modelOf(base, [order("infiltration")]);
    expect(mark(switched, "infiltration")).toBe("planned");
    expect(mark(switched, "columns")).toBe("paused");
    expect(switched.slots[0]).toMatchObject({ itemId: item("infiltration"), planned: true });
    // Paused in the engine's own state, and a contested item another side holds.
    const paused = withEntry(started(), { progress: { infiltration: 1 }, slots: [null, null] });
    expect(mark(modelOf(paused), "infiltration")).toBe("paused");
    const taken = { ...started(), manifest: { ...started().manifest!, held: { ["condor" as never]: blue } } };
    expect(mark(modelOf(taken), "condor")).toBe("taken");
    expect(modelOf(taken).byId.get(item("condor"))!.takenBy).toBe(blue);
    // An item that rules this one out is being worked on: it is locked.
    expect(
      mark(
        modelOf(
          withEntry(started(), {
            done: { drill: { count: 1, turn: 1 } },
            progress: { militias: 0 },
            slots: [item("militias"), null]
          })
        ),
        "columns"
      )
    ).toBe("locked");
  });

  it("says when an item lands, from what is done", () => {
    const state = { ...started(), turnNumber: 4 };
    expect(modelOf(state).byId.get(item("volunteers"))!.readyTurn).toBe(5);
    const half = withEntry(state, { progress: { volunteers: 1 }, slots: [item("volunteers"), null] });
    expect(modelOf(half).byId.get(item("volunteers"))).toMatchObject({
      mark: "active",
      progress: 1,
      readyTurn: 4,
      slot: 0
    });
  });

  it("finds what an item needs, opens and closes", () => {
    const model = modelOf();
    expect(model.byId.get(item("columns"))).toMatchObject({ requires: ["drill"], closes: ["militias"], depth: 1 });
    expect(model.byId.get(item("drill"))!.opens).toEqual(["columns"]);
    expect(model.byId.get(item("anti-tank"))!.requires).toEqual(["infiltration"]);
  });

  it("counts the slots, and names the building that gives a second", () => {
    expect(modelOf().slots).toHaveLength(1);
    expect(modelOf().slotBuilding).toBe("Foreign Office");
    const two = {
      ...started(),
      subTerritories: {
        ...started().subTerritories,
        "west-town-quarter": {
          ...started().subTerritories["west-town-quarter" as never]!,
          buildings: ["barracks", "foreign-office"]
        }
      }
    } as GameState;
    expect(modelOf(two).slots).toHaveLength(2);
    expect(modelOf(two).slotBuilding).toBeUndefined();
  });
});

describe("the tree's layout", () => {
  const model = modelOf();
  const layout = layoutOf(model);

  it("puts branches in lanes and each item in the column of its depth", () => {
    expect(layout.lanes.map((lane) => lane.name)).toEqual(["Army", "State", "Common technology", "Foreign aid"]);
    expect(layout.spots.get(item("drill"))!.x).toBe(0);
    expect(layout.spots.get(item("columns"))!.x).toBeGreaterThan(0);
    expect(layout.spots.get(item("militias"))!.x).toBe(0);
    expect(layout.spots.get(item("columns"))!.y).not.toBe(layout.spots.get(item("militias"))!.y);
    expect(layout.links.map((link) => link.id)).toContain("drill->columns");
    expect(layout.height).toBeGreaterThan(NODE_HEIGHT);
  });

  it("starts on the next options, at a readable zoom, not on the whole tree", () => {
    const view = startViewport(model, layout, { height: 300, width: 390 });
    const whole = wholeViewport(layout, { height: 300, width: 390 });
    expect(view.zoom).toBeGreaterThanOrEqual(START_ZOOM);
    expect(view.zoom).toBeGreaterThan(whole.zoom);
    expect(nextOptions(model)[0]!.mark).toBe("open");
  });

  it("starts on what is in hand first, and on the top of the tree when nothing may be started", () => {
    const working = modelOf(withEntry(started(), { progress: { volunteers: 0 }, slots: [item("volunteers"), null] }));
    expect(nextOptions(working)[0]!.id).toBe(item("volunteers"));
    const nothing = { ...model, byId: new Map(), nodes: [], lanes: [] } as ManifestModel;
    expect(startViewport(nothing, layoutOf(nothing), { height: 300, width: 390 })).toEqual({ x: 24, y: 24, zoom: 1 });
    expect(wholeViewport(layoutOf(nothing), { height: 300, width: 390 })).toEqual({ x: 24, y: 24, zoom: 1 });
    const locked = modelOf(withEntry(started(), { done: {}, progress: {}, slots: [null, null] }), [], blue);
    expect(startViewport(locked, layoutOf(locked), { height: 300, width: 390 }).zoom).toBeGreaterThan(0);
  });

  it("centres a spot", () => {
    const view = centredOn({ x: 0, y: 0 }, { height: 300, width: 400 }, 1);
    expect(view.x + NODE_WIDTH / 2).toBe(200);
  });
});

describe("keys between items", () => {
  const model = modelOf();
  const layout = layoutOf(model);

  it("go on to what an item opens and back to what it needs", () => {
    expect(neighbour(model, layout, item("drill"), "ArrowRight")).toBe(item("columns"));
    expect(neighbour(model, layout, item("columns"), "ArrowLeft")).toBe(item("drill"));
  });

  it("go to the nearest item up, down, and across when nothing is linked", () => {
    expect(neighbour(model, layout, item("drill"), "ArrowDown")).toBeDefined();
    expect(neighbour(model, layout, item("staff-college"), "ArrowUp")).toBeDefined();
    expect(neighbour(model, layout, item("loan"), "ArrowRight")).toBeDefined();
    expect(neighbour(model, layout, item("drill"), "ArrowLeft")).toBeUndefined();
    expect(neighbour(model, layout, item("nothing-here"), "ArrowLeft")).toBeUndefined();
  });
});

describe("the words", () => {
  it("say each state, with its progress", () => {
    const base = withEntry(started(), {
      done: { drill: { count: 1, turn: 1 } },
      progress: { columns: 1, volunteers: 1 },
      slots: [item("volunteers"), null]
    });
    const model = modelOf(base);
    const say = (id: string): string => spoken(front, model.byId.get(item(id))!);
    expect(say("volunteers")).toBe(
      t("manifestScreen.spoken.active", { done: "1", name: "Foreign volunteers", turns: "2" })
    );
    expect(say("drill")).toBe(t("manifestScreen.spoken.done", { name: "Parade drill" }));
    expect(say("columns")).toBe(
      t("manifestScreen.spoken.paused", { done: "1", name: "Volunteer columns", turns: "2" })
    );
    expect(say("infiltration")).toBe(t("manifestScreen.spoken.open", { name: "Infiltration tactics", turns: 1 }));
    expect(say("anti-tank")).toBe(t("manifestScreen.spoken.locked", { name: "Anti-tank guns" }));
    expect(say("militias")).toBe(t("manifestScreen.spoken.locked", { name: "Home militias" }));
    expect(spoken(front, modelOf(started(), [order("drill")]).byId.get(item("drill"))!)).toBe(
      t("manifestScreen.spoken.planned", { name: "Parade drill", turn: "1" })
    );
    const taken = { ...started(), manifest: { ...started().manifest!, held: { ["condor" as never]: blue } } };
    expect(spoken(front, modelOf(taken).byId.get(item("condor"))!)).toBe(
      t("manifestScreen.spoken.taken", { name: "Air legion", side: "Blue Union" })
    );
    expect(markWord("taken", front, modelOf(taken).byId.get(item("condor")))).toBe(
      t("manifestScreen.taken", { side: "Blue Union" })
    );
    expect(markWord("taken", front)).toBe("Taken");
    expect(stateLine(front, model.byId.get(item("volunteers"))!)).toBe(
      "In progress · 1 of 2 turns" // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    );
    expect(stateLine(front, model.byId.get(item("drill"))!)).toBe("Done");
  });
});
