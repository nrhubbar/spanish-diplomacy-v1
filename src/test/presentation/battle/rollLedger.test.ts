// The ledger's Air Support words come from the catalogs the module loads itself, so they read
// the same with nothing else imported (no app, no i18n bootstrap).
import { describe, expect, it } from "vitest";
import { effectName, withPlannedAir } from "../../../main/presentation/battle/rollLedger";
import { spainWithAir, faction, unit } from "../../support/support";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/air";

const scenario = spainWithAir();
const republic = faction("republic");

describe("the roll ledger's Air Support words", () => {
  it("names the planned aircraft, for either side, from the catalogs", () => {
    const one = {
      factionId: republic,
      kind: "air-support" as const,
      role: "attack" as const,
      roll: 3,
      unitIds: [unit("rep-ni52-fighters")]
    };
    expect(effectName(one, scenario)).toBe(t("air.ledgerSupportCount", { count: 1 }));
    expect(effectName({ ...one, unitIds: [] }, scenario)).toBe("Air Support");
    expect(
      effectName(
        { ...one, role: "defence" as never, unitIds: [one.unitIds[0]!, unit("rep-breguet-bombers")] },
        scenario
      )
    ).toBe("Defenders' Air Support, 2 aircraft"); // wording-ok: air result names come from the scenario data
    expect(withPlannedAir(scenario, { rows: [], total: 0 }, undefined)).toEqual({ rows: [], total: 0 });
  });
});
