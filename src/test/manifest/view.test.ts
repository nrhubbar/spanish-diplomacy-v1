import { describe, expect, it } from "vitest";
import { checkOrders } from "../../main/game/submission";
import { parseCommand } from "../../main/game/commandSchema";
import { ordersFor, outcomesFor, viewFor } from "../../main/engine/visibility";
import type { GameState, ManifestState } from "../../main/engine/types";
import { blue, item, manifest, red, scenario, start, turn } from "./helpers";

/** Red has started and finished things; blue has too. */
function played(): { readonly state: GameState; readonly result: ReturnType<typeof turn> } {
  const first = turn(start(), [manifest(red, "drill"), manifest(blue, "merchants")]);
  const second = turn({ ...first.finalState, turnNumber: 2 }, [manifest(red, "volunteers")]);
  return { result: first, state: second.finalState };
}

describe("a seat's view of Manifesting", () => {
  it("shows its own tree whole and no one else's progress, slots or active item", () => {
    const { state } = played();
    const own = viewFor(scenario, state, red).manifest as ManifestState;
    const rival = viewFor(scenario, state, blue).manifest as ManifestState;
    expect(own.factions[red]?.progress[item("volunteers")]).toBeDefined();
    expect(own.factions[red]?.slots).toContain(item("volunteers"));
    expect(rival.factions[red]?.progress).toEqual({});
    expect(rival.factions[red]?.slots.every((slot) => slot === null)).toBe(true);
    expect(JSON.stringify(rival.factions[red])).not.toContain("volunteers");
  });

  it("shows other sides' finished items, and the contested items taken", () => {
    const { state } = played();
    const finished = {
      ...state,
      manifest: { ...(state.manifest as ManifestState), held: { [item("condor")]: red } }
    } as GameState;
    const rival = viewFor(scenario, finished, blue).manifest as ManifestState;
    expect(rival.factions[red]?.done[item("drill")]).toBeDefined();
    expect(rival.held).toEqual({ condor: red });
  });

  it("shows nobody's tree to a report that is for no seat except what is finished", () => {
    const { state } = played();
    const open = viewFor(scenario, state, undefined).manifest as ManifestState;
    expect(JSON.stringify(open)).not.toContain('progress":{"v');
    for (const entry of Object.values(open.factions)) expect(entry.slots.every((slot) => slot === null)).toBe(true);
  });

  it("keeps a rival's starts, progress, refunds and orders out of the report; finished items stay public", () => {
    const { result } = played();
    const seenByBlue = outcomesFor(scenario, result.finalState, result.outcomes, blue).filter((outcome) =>
      outcome.kind.startsWith("manifest")
    );
    expect(
      seenByBlue.every(
        (outcome) => !("factionId" in outcome) || outcome.factionId === blue || outcome.kind === "manifest-completed"
      )
    ).toBe(true);
    expect(seenByBlue.some((outcome) => outcome.kind === "manifest-started" && outcome.factionId === red)).toBe(false);
    const orders = ordersFor(scenario, result.finalState, result.submittedOrders, blue);
    expect(orders.some((order) => order.kind === "manifest" && order.factionId === red)).toBe(false);
    expect(orders.some((order) => order.kind === "manifest" && order.factionId === blue)).toBe(true);
    expect(
      outcomesFor(scenario, result.finalState, result.outcomes, undefined).some(
        (outcome) => outcome.kind === "manifest-started"
      )
    ).toBe(false);
  });
});

describe("forged Manifest orders are refused before they are saved", () => {
  it("another side's item, an unknown item, a bad slot, another side's name, too many orders", () => {
    const refused = (orders: Parameters<typeof checkOrders>[3], factionId = red): string | undefined => {
      const result = checkOrders(scenario, start(), factionId, orders);
      return result.ok ? undefined : result.refusal.code;
    };
    expect(refused([manifest(red, "drill")])).toBeUndefined();
    expect(refused([manifest(red, "depot-stock")])).toBe("manifest-not-for-faction");
    expect(refused([manifest(red, "ghost")])).toBe("manifest-unknown-item");
    expect(refused([manifest(red, "drill", 5)])).toBe("manifest-no-such-slot");
    expect(refused([manifest(red, "drill", -1)])).toBe("manifest-no-such-slot");
    expect(refused([manifest(blue, "depot-stock")])).toBe("order-of-another-faction");
    expect(refused([manifest(red, "drill", 0), manifest(red, "loan", 1)])).toBe("manifest-no-such-slot");
    expect(refused([manifest(red, "drill", 0), manifest(red, "loan", 0)])).toBe("manifest-slot-used");
  });

  it("the cost is checked against what is left after builds and recruits", () => {
    const funds = (amount: number): GameState => ({
      ...start(),
      treasuries: { ...start().treasuries, [red]: { funds: amount, manpower: 5 } as never }
    });
    const recruit = {
      factionId: red,
      kind: "recruit" as const,
      territoryId: "westfold" as never,
      unitTypeId: "foot" as never
    };
    const build = {
      factionId: red,
      kind: "build" as const,
      project: { buildingId: "airfield" as never, kind: "building" as const },
      subTerritoryId: "west-town-quarter" as never
    };
    // The drill costs 3. Alone, 6 Funds cover it; after a recruit (4) they do not; after a build (6) they do not.
    expect(checkOrders(scenario, funds(6), red, [manifest(red, "drill")])).toEqual({ ok: true });
    expect(checkOrders(scenario, funds(6), red, [recruit, manifest(red, "drill")])).toMatchObject({
      ok: false,
      refusal: { code: "manifest-short" }
    });
    expect(checkOrders(scenario, funds(9), red, [build, manifest(red, "drill")])).toEqual({ ok: true });
    expect(checkOrders(scenario, funds(8), red, [build, manifest(red, "drill")])).toMatchObject({
      ok: false,
      refusal: { code: "manifest-short" }
    });
  });

  it("the wire format refuses a negative or fractional slot and a missing item", () => {
    const order = { factionId: "red", itemId: "drill", kind: "manifest", slot: 0 };
    const save = (orders: unknown[]): boolean =>
      parseCommand({ factionId: "red", kind: "save-orders", orders, revision: 0, turnNumber: 1 }).ok;
    expect(save([order])).toBe(true);
    expect(save([{ ...order, slot: -1 }])).toBe(false);
    expect(save([{ ...order, slot: 0.5 }])).toBe(false);
    expect(save([{ ...order, itemId: undefined }])).toBe(false);
    expect(save([{ ...order, itemId: "constructor" }])).toBe(false);
  });
});
