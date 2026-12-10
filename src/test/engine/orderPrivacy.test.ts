import { describe, expect, it } from "vitest";
import { assertNever } from "../../main/engine/exhaustive";
import { builtInModuleRegistry } from "../../main/engine/modules";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, ItemId, Order, SubTerritoryId, UnitTypeId } from "../../main/engine/types";
import { isPublicOrder, ordersFor } from "../../main/engine/visibility";
import { loadPackage } from "../../main/scenarios/loader";
import { modularMap, modularScenario } from "../support/modularFixture";
import { faction, territory, unit } from "../support/support";

// The small two-sided fixture, every block filled: privacy reads only where an order is.
const scenario = loadPackage({
  assetPaths: new Set([
    "src/test/fixtures/scenarios/tiny-front/geometry.svg",
    "src/test/fixtures/scenarios/tiny-front/foot.svg"
  ]),
  mapDocument: modularMap(),
  mapPath: "m",
  modules: builtInModuleRegistry,
  scenarioDocument: modularScenario(),
  scenarioPath: "s"
}).scenario;
const start = initialGameState(scenario);
const red = faction("red");
const blue = faction("blue");
const westfold = territory("westfold");
const soldier = unit("red-guard");

interface Case {
  readonly order: Order;
  /** Every faction sees it once the turn is revealed. */
  readonly public: boolean;
  /** Another faction whose recon reveals Westfold sees it. */
  readonly seenThroughRecon: boolean;
}

/** One order of every kind, all in Westfold; a new order kind fails to compile here until it has a case. */
const cases: Readonly<Record<Order["kind"], readonly Case[]>> = {
  "air-mission": [
    {
      order: {
        factionId: red,
        kind: "air-mission",
        mission: { kind: "support", territoryId: westfold },
        unitId: unit("red-flyers")
      },
      public: true,
      seenThroughRecon: true
    },
    {
      order: {
        factionId: red,
        kind: "air-mission",
        mission: { kind: "recon", territoryId: westfold },
        unitId: unit("red-scouts")
      },
      public: false,
      seenThroughRecon: false
    }
  ],
  build: [
    {
      order: {
        factionId: red,
        kind: "build",
        project: { developmentId: "farms" as never, kind: "development" },
        subTerritoryId: "west-town-quarter" as SubTerritoryId
      },
      public: false,
      seenThroughRecon: true
    }
  ],
  disband: [{ order: { factionId: red, kind: "disband", unitId: soldier }, public: false, seenThroughRecon: false }],
  manifest: [
    {
      order: { factionId: red, itemId: "any-item" as ItemId, kind: "manifest", slot: 0 },
      public: false,
      seenThroughRecon: false
    }
  ],
  move: [
    {
      order: { factionId: red, from: westfold, kind: "move", to: territory("highlands"), unitId: soldier },
      public: true,
      seenThroughRecon: true
    }
  ],
  recruit: [
    {
      order: { factionId: red, kind: "recruit", territoryId: westfold, unitTypeId: "foot" as UnitTypeId },
      public: false,
      seenThroughRecon: true
    }
  ],
  replenish: [{ order: { factionId: red, kind: "replenish", unitId: soldier }, public: false, seenThroughRecon: true }],
  sack: [
    {
      order: { factionId: red, kind: "sack", unitId: unit("red-staff") },
      public: true,
      seenThroughRecon: true
    }
  ],
  withdraw: [
    {
      order: { factionId: red, from: westfold, kind: "withdraw", to: territory("highlands"), unitId: soldier },
      public: true,
      seenThroughRecon: true
    }
  ]
};

const reconOfWestfold: GameState = {
  ...start,
  reveals: [{ territoryId: westfold, untilTurn: start.turnNumber, viewerFactionId: blue }]
};

describe("which orders other factions see", () => {
  for (const [kind, list] of Object.entries(cases)) {
    for (const entry of list) {
      const label = entry.order.kind === "air-mission" ? `${kind} (${entry.order.mission.kind})` : kind;

      it(`${label}: public ${String(entry.public)}, seen through recon ${String(entry.seenThroughRecon)}`, () => {
        expect(isPublicOrder(entry.order)).toBe(entry.public);
        expect(ordersFor(scenario, start, [entry.order], red)).toEqual([entry.order]);
        expect(ordersFor(scenario, start, [entry.order], blue)).toEqual(entry.public ? [entry.order] : []);
        expect(ordersFor(scenario, reconOfWestfold, [entry.order], blue)).toEqual(
          entry.seenThroughRecon ? [entry.order] : []
        );
      });
    }
  }

  it("refuses loudly an order kind it does not know", () => {
    // An order from outside the types, as an old or tampered saved game might hold.
    const stray = JSON.parse(`{ "factionId": "red", "kind": "parley", "unitId": "${soldier}" }`) as never;
    expect(() => isPublicOrder(stray)).toThrow(/unhandled order kind/);
    expect(() => assertNever(stray, "order kind")).toThrow(/parley/);
  });
});
