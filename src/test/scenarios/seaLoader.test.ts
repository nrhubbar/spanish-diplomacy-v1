import { describe, expect, it } from "vitest";
import { isSeaZone, neighborsOf, placeName } from "../../main/engine/lookup";
import { loadRules, PackageValidationError } from "../../main/scenarios/loader";
import { type Json } from "../support/modularFixture";
import { seaDocument, seaWorld, zone } from "../support/seaFixture";
import { shippedRegistry, spainId } from "../support/support";

function issuesOf(document: Json): readonly string[] {
  try {
    loadRules({ scenarioDocument: document, scenarioPath: "sea" });
    return [];
  } catch (error) {
    if (error instanceof PackageValidationError) return error.issues;
    throw error;
  }
}

const connections = (document: Json): Json[] => document["connections"] as Json[];

describe("sea zones in the scenario package", () => {
  it("loads zones apart from the territories, with their connections in the neighbour index", () => {
    const scenario = seaWorld();
    expect(scenario.seaZones.map((each) => each.id)).toEqual(["west-sea", "mid-sea", "east-sea", "north-sea"]);
    expect(scenario.territories.some((territory) => isSeaZone(scenario, territory.id))).toBe(false);
    expect(isSeaZone(scenario, zone("mid-sea"))).toBe(true);
    expect(placeName(scenario, zone("mid-sea"))).toBe("mid-sea");
    expect(neighborsOf(scenario, zone("west-sea")).map((n) => n.territoryId)).toEqual(
      expect.arrayContaining(["westfold", "lowlands", "mid-sea"])
    );
    expect(neighborsOf(scenario, zone("westfold"))).toContainEqual({ kind: "sea", territoryId: "west-sea" });
    expect(scenario.connections.find((each) => each.between.includes(zone("east-sea")) && each.coast)?.coast).toBe(
      "port-quarter"
    );
    const frigate = scenario.unitTypes.find((type) => type.id === "frigate");
    expect(frigate).toMatchObject({ kind: "naval", seaMoves: 3 });
    expect(scenario.unitTypes.find((type) => type.id === "ship-of-the-line")?.shoreSupport).toBe(1);
    expect(scenario.movement?.armyAtSea).toBe(1);
    expect(scenario.d20.modifiers.atSeaDefence).toBe(-4);
    expect(scenario.buildings.find((each) => each.id === "dockyard")).toMatchObject({
      excludes: ["commercial-port"],
      needsPort: true
    });
  });

  it("leaves the shipped scenarios without zones, their optional sea fields absent", () => {
    const spain = shippedRegistry().require(spainId).scenario;
    expect(spain.seaZones).toEqual([]);
    expect(spain.index.seaZones.size).toBe(0);
    expect(spain.d20.modifiers).not.toHaveProperty("atSeaDefence");
    expect(spain.buildings.every((building) => building.needsPort === undefined)).toBe(true);
  });

  it("refuses a zone without connections, a zone sharing a territory's id, and a land connection to a zone", () => {
    const lonely = seaDocument();
    lonely["seaZones"] = [...(lonely["seaZones"] as Json[]), { id: "far-sea", name: "Far", note: "x" }];
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issuesOf(lonely).join("\n")).toContain('"far-sea" has no connections');
    const clash = seaDocument();
    clash["seaZones"] = [...(clash["seaZones"] as Json[]), { id: "isle", name: "Isle", note: "x" }];
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issuesOf(clash).join("\n")).toContain("also a territory's id");
    const landward = seaDocument();
    landward["connections"] = [
      ...connections(landward),
      { "@type": "land", "@data": { between: ["highlands", "north-sea"] } }
    ];
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issuesOf(landward).join("\n")).toContain("is a sea connection");
  });

  it("checks a connection's coast and entry, and that a ship has a speed", () => {
    const wrongCoast = seaDocument();
    wrongCoast["connections"] = [
      ...connections(wrongCoast),
      { "@type": "sea", "@data": { between: ["highlands", "north-sea"], coast: "lowlands" } },
      { "@type": "sea", "@data": { between: ["north-sea", "east-sea"], coast: "isle" } },
      {
        "@type": "sea",
        "@data": { between: ["harbor", "lowlands"], coast: "lowlands", entry: ["port-quarter", "lowlands"] }
      },
      {
        "@type": "sea",
        "@data": { between: ["lowlands", "north-sea"], entry: ["lowlands", "lowlands"], coast: "nowhere" }
      }
    ];
    const issues = issuesOf(wrongCoast).join("\n");
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain('"lowlands" is not in "highlands"');
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain("two sea zones have no coast");
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain("only a connection to a sea zone names a coast");
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain("names a coast instead");
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain('unknown sub-territory "nowhere"');
    const slow = seaDocument();
    slow["unitTypes"] = (slow["unitTypes"] as Json[]).map((type) =>
      type["id"] === "gunboat"
        ? { ...type, seaMoves: undefined }
        : type["id"] === "foot"
          ? { ...type, seaMoves: 2, shoreSupport: 1 }
          : type
    );
    const speeds = issuesOf(slow).join("\n");
    // wording-ok: loader issue for scenario authors, not player wording
    expect(speeds).toContain('"gunboat" needs seaMoves');
    // wording-ok: loader issue for scenario authors, not player wording
    expect(speeds).toContain('"foot" cannot have seaMoves');
    // wording-ok: loader issue for scenario authors, not player wording
    expect(speeds).toContain("only a naval type gives it");
  });

  it("needs the allowance movement module, and checks ports and exclusions of buildings", () => {
    const stepping = seaDocument();
    stepping["rules"] = { ...(stepping["rules"] as Json), movement: "single-step" };
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issuesOf(stepping).join("\n")).toContain('need the "allowance" movement module');
    const still = seaDocument();
    still["movement"] = { landingsPerPortLevel: 1 };
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issuesOf(still).join("\n")).toContain("movement.armyAtSea");
    const crowded = seaDocument();
    crowded["subTerritories"] = (crowded["subTerritories"] as Json[]).map((sub) =>
      sub["id"] === "port-quarter"
        ? { ...sub, buildings: [...(sub["buildings"] as string[]), "commercial-port"] }
        : sub["id"] === "lowlands"
          ? { ...sub, buildings: ["commercial-port"] }
          : sub
    );
    crowded["buildings"] = [
      ...(crowded["buildings"] as Json[]),
      { id: "folly", name: "Folly", cost: { funds: 1 }, turns: 1, excludes: ["folly", "nothing"] }
    ];
    const issues = issuesOf(crowded).join("\n");
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain('"commercial-port" and "dockyard" cannot stand together');
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain('"commercial-port" needs a port');
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain("cannot exclude itself");
    // wording-ok: loader issue for scenario authors, not player wording
    expect(issues).toContain('unknown building "nothing"');
  });
});
