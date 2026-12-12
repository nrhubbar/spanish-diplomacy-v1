import { describe, expect, it } from "vitest";
import {
  applyBuildOrder,
  maxLevel,
  plannedSpend,
  siteRefusal,
  validateBuildOrder,
  withBuildOrders
} from "../../../main/engine/economy/catalogue";
import { initialGameState } from "../../../main/engine/resolution";
import type {
  BuildOrder,
  BuildProject,
  BuildingId,
  DevelopmentId,
  GameState,
  Order,
  Resources,
  SubTerritoryId,
  UnitTypeId
} from "../../../main/engine/types";
import { faction, said, spainWithAir, territory, verdictText } from "../../support/support";
import { pinned } from "../../support/pinned";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/manifest";
import "../../../main/i18n/en/refusals";

/** The build catalogue's limits on the Spanish board. */

const scenario = pinned(spainWithAir());
const republic = faction("republic");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;
const building = (id: string): BuildProject => ({ buildingId: id as BuildingId, kind: "building" });
const develop = (id: string): BuildProject => ({ developmentId: id as DevelopmentId, kind: "development" });
const order = (where: string, project: BuildProject): BuildOrder => ({
  factionId: republic,
  kind: "build",
  project,
  subTerritoryId: sub(where)
});

function rich(): GameState {
  const base = initialGameState(scenario);
  return { ...base, treasuries: { ...base.treasuries, [republic]: { funds: 99, manpower: 99 } as Resources } };
}

describe("where a building may go", () => {
  const state = rich();

  it("Barracks only in a capital sub-territory, the only place it unlocks anything", () => {
    expect(said(scenario, siteRefusal(scenario, state, republic, sub("girona"), building("barracks")))).toBe(
      t("refusals.needsCapital")
    );
    // Alicante is not a capital, but has a city, so a Factory may be built there.
    expect(siteRefusal(scenario, state, republic, sub("alicante"), develop("factory"))).toBeUndefined();
    // Valencia's capital has both already; Murcia's capital may take a Depot.
    expect(said(scenario, siteRefusal(scenario, state, republic, sub("valencia"), building("barracks")))).toBe(
      "Already built."
    );
    expect(siteRefusal(scenario, state, republic, sub("murcia"), building("depot"))).toBeUndefined();
    const capitals = new Set(scenario.territories.map((entry) => entry.capitalSubTerritoryId));
    for (const site of scenario.subTerritories) {
      if (!capitals.has(site.id))
        expect(state.subTerritories[site.id]?.buildings.some((id) => id === "barracks")).toBe(false);
    }
  });

  it("a Factory needs a city, an upgrade needs its base, and other buildings go anywhere held", () => {
    expect(said(scenario, siteRefusal(scenario, state, republic, sub("girona"), develop("factory")))).toBe(
      t("refusals.needsCity")
    );
    expect(said(scenario, siteRefusal(scenario, state, republic, sub("girona"), building("paved-airfield")))).toBe(
      t("refusals.needsBuilding", { building: "Airfield" })
    );
    expect(siteRefusal(scenario, state, republic, sub("girona"), building("hospital"))).toBeUndefined();
    expect(said(scenario, siteRefusal(scenario, state, republic, sub("girona"), develop("factory")))).toBe(
      t("refusals.needsCity")
    );
    expect(said(scenario, siteRefusal(scenario, state, republic, sub("girona"), building("no-such-thing")))).toBe(
      t("refusals.projectUnavailable")
    );
    expect(said(scenario, siteRefusal(scenario, state, republic, sub("nowhere"), building("hospital")))).toBe(
      "Unknown district."
    );
    expect(said(scenario, siteRefusal(scenario, state, faction("north"), sub("girona"), building("hospital")))).toMatch(
      /is not yours/u
    );
  });

  it("levels stop at their maximum, rail and port included", () => {
    expect(maxLevel(scenario, { improvement: "rail", kind: "improvement" })).toBe(2);
    expect(maxLevel(scenario, { improvement: "port", kind: "improvement" })).toBe(2);
    expect(maxLevel(scenario, develop("unknown"))).toBe(0);
    // Barcelona starts at rail 2, its main lines' level, so a repair has nothing to raise.
    expect(
      said(
        scenario,
        siteRefusal(scenario, state, republic, sub("barcelona"), { improvement: "rail", kind: "improvement" })
      )
    ).toBe(t("refusals.maxLevel", { level: "2" }));
    // Madrid lists no port.
    expect(
      said(
        scenario,
        siteRefusal(scenario, state, republic, sub("madrid"), { improvement: "port", kind: "improvement" })
      )
    ).toBe(t("refusals.notHere", { district: "Madrid" }));
    expect(siteRefusal(scenario, state, republic, sub("barcelona"), develop("factory"))).toBeUndefined();
    expect(maxLevel(scenario, develop("factory"))).toBe(3);
  });
});

describe("queuing and pricing builds", () => {
  it("refuses an order it cannot pay and skips it in the planned state", () => {
    const base = initialGameState(scenario);
    const poor: GameState = { ...base, treasuries: { ...base.treasuries, [republic]: { funds: 1 } as Resources } };
    const failed = applyBuildOrder(scenario, poor, order("girona", building("hospital")));
    expect(failed).toEqual({
      ok: false,
      refusal: { code: "resources-short", short: [{ amount: 5, resourceId: "funds" }] }
    });
    expect(verdictText(scenario, failed.ok ? { ok: true } : failed)).toBe(
      t("refusals.needsMore", { amounts: t("refusals.moreOf", { amount: 5, resource: "Funds" }) })
    );
    expect(withBuildOrders(scenario, poor, [order("girona", building("hospital"))])).toBe(poor);
    const queued = applyBuildOrder(scenario, rich(), order("girona", building("hospital")));
    expect(queued.ok && queued.state.subTerritories[sub("girona")]?.queue).toHaveLength(1);
  });

  it("prices builds and recruits, and ignores what it does not know", () => {
    const orders: Order[] = [
      order("girona", building("hospital")),
      order("girona", building("no-such-thing")),
      {
        factionId: republic,
        kind: "recruit",
        territoryId: territory("catalunya"),
        unitTypeId: "infantry-regiment" as UnitTypeId
      },
      {
        factionId: republic,
        kind: "recruit",
        territoryId: territory("catalunya"),
        unitTypeId: "no-such-type" as UnitTypeId
      },
      { factionId: republic, kind: "replenish", unitId: "rep-sevilla-34" as never }
    ];
    expect(plannedSpend(scenario, orders)).toEqual({ funds: 12, manpower: 1 });
  });
});

describe("the Factory's Manpower", () => {
  const cantabria = (): BuildOrder => order("cantabria", develop("factory"));
  const short = (manpower: number): GameState => {
    const base = initialGameState(scenario);
    return { ...base, treasuries: { ...base.treasuries, [republic]: { funds: 99, manpower } as Resources } };
  };

  it("charges its 4 Manpower with the Funds when it is queued", () => {
    const applied = applyBuildOrder(scenario, short(10), cantabria());
    expect(applied.ok && applied.paid).toEqual({ funds: 4, manpower: 4 });
    expect(applied.ok && applied.state.treasuries[republic]).toEqual({ funds: 95, manpower: 6 });
    expect(plannedSpend(scenario, [cantabria()])).toEqual({ funds: 4, manpower: 4 });
  });

  it("refuses the order when the Manpower is short", () => {
    expect(applyBuildOrder(scenario, short(3), cantabria())).toEqual({
      ok: false,
      refusal: { code: "resources-short", short: [{ amount: 1, resourceId: "manpower" }] }
    });
    expect(validateBuildOrder(scenario, short(3), cantabria())).toEqual({
      ok: false,
      refusal: { code: "resources-short", short: [{ amount: 1, resourceId: "manpower" }] }
    });
  });
});
