// The treaty builder's model: the treaty as the engine reads it, the lists the sections draw, and the changes a tap makes.
import { describe, expect, it } from "vitest";
import type { FactionId, Order } from "../../../../main/engine/types";
import { raisedUnitId } from "../../../../main/engine/recruitment/unitIds";
import { unitName } from "../../../../main/presentation/words/names";
import { emptyBuild } from "../../../../main/presentation/screens/diplomacy/build";
import {
  builderModel,
  clausesIn,
  leaveTo,
  withAttached,
  withChoice,
  withSide
} from "../../../../main/presentation/screens/diplomacy/builder";
import { north, republic, south, spainFull, started } from "../../../ui/diplomacy/harness";

const move = (unitId: string, to: string): Order =>
  ({ factionId: republic, from: "madrid", kind: "move", to, unitId }) as unknown as Order;
const input = (build = emptyBuild([north]), plan: { key: `unit:${string}`; order: Order }[] = []) => ({
  build,
  committed: new Set<FactionId>(),
  plan,
  scenario: spainFull,
  state: started(),
  viewer: republic
});

describe("the builder's model", () => {
  it("says an empty treaty cannot be sent, and offers the other sides by stance", () => {
    const model = builderModel(input());
    expect(model.sendable).toBe(false);
    expect(model.refusal).toBeUndefined();
    expect(model.names).toEqual(["Northern Insurgent Command"]); // wording-ok: name from the scenario or the app, not catalog wording
    expect(model.candidates.flatMap((group) => group.sides.map((side) => side.id))).toEqual([south]);
    expect(model.canAddSide).toBe(true);
    expect(model.sections).toEqual(["ask", "offer"]);
    expect(model.summary).toEqual([]);
    expect(model.folds).toBe(false);
  });

  it("lists a demand's attachable orders, named by unit and place, and stops at the most it may carry", () => {
    const unit = Object.values(started().units).find((each) => each.factionId === republic)!;
    const place = spainFull.territories.find((territory) => territory.id !== unit.territoryId)!;
    const plan = [{ key: `unit:${unit.id}` as const, order: move(unit.id, place.id) }];
    const demand = { ...emptyBuild([north], true), attach: [], kept: [] };
    const model = builderModel(input(demand, plan));
    expect(model.sections).toEqual(["ask"]);
    expect(model.canAddSide).toBe(false);
    expect(model.attach).toEqual([
      {
        full: false,
        key: `unit:${unit.id}`,
        label: `${unitName(spainFull, unit.id)}: ${place.name}`,
        on: false
      }
    ]);
    const on = builderModel(input(withAttached(demand, `unit:${unit.id}`, true), plan));
    expect(on.attach[0]?.on).toBe(true);
    expect(on.body.ultimatum?.orders).toHaveLength(1);
    // A unit raised in play has no scenario definition: it is named all the same.
    const type = spainFull.unitTypes.find((each) => each.kind === "ground")!;
    const id = raisedUnitId(republic, type.id, 3);
    const named = builderModel(input(demand, [{ key: `unit:${id}`, order: move(id, place.id) }]));
    expect(named.attach[0]?.label).toBe(`${type.name} No. 3: ${place.name}`);
  });

  it("adds a clause from the menu and closes it", () => {
    const build = { ...emptyBuild([north]), menu: "offer" as const };
    const { kit } = builderModel(input(build));
    const added = withChoice(build, kit, "offer", "transfer");
    expect(clausesIn(added, "offer")).toHaveLength(1);
    expect(added.menu).toBeUndefined();
  });

  it("ticks sides on and off, and leaves to where the builder came from", () => {
    const two = withSide(emptyBuild([north]), south, true);
    expect(two.others).toEqual([north, south]);
    expect(withSide(two, north, false).others).toEqual([south]);
    expect(leaveTo(emptyBuild([north]))).toEqual({ id: north, view: "side" });
    expect(leaveTo(two)).toEqual({ view: "list" });
    expect(leaveTo({ ...two, amend: { id: "d", revision: 1 } })).toEqual({ id: "d", view: "draft" });
  });
});
