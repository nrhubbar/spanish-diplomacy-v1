// @vitest-environment jsdom
import type { PlannedAir } from "../../main/engine/air/groundSupport";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "../../main/i18n/en/app";
import "../../main/i18n/en/card";
import { RollLedger } from "../../main/components/RollLedger";
import type { CombatModifier } from "../../main/engine/types";
import { effectName, rollLedger, withPlannedAir } from "../../main/presentation/battle/rollLedger";
import { t } from "../../main/i18n";
import "../../main/i18n/en/air";
import "../../main/i18n/en/common";
import { faction, spain, unit } from "../support/support";

afterEach(cleanup);

const scenario = spain();
const [general] = scenario.generals;
const north = faction("north");

describe("the roll ledger", () => {
  it("names every effect plainly", () => {
    const named = (modifier: CombatModifier): string => effectName(modifier, scenario);
    expect(named({ factionId: north, generalId: general!.id, kind: "general", role: "defence", roll: -1 })).toBe(
      `${general!.name} commands`
    );
    expect(() =>
      named({ factionId: north, generalId: "x" as never, kind: "general", role: "defence", roll: -1 })
    ).toThrow();
    const trait = scenario.generalTraits.find((each) => each.id === general!.traitId)!;
    expect(named({ generalId: general!.id, kind: "trait", role: "attack", roll: 1, traitId: general!.traitId })).toBe(
      `${general!.name} is ${trait.name.toLowerCase()}`
    );
    expect(() =>
      named({ generalId: general!.id, kind: "trait", role: "attack", roll: 1, traitId: "x" as never })
    ).toThrow();
    expect(named({ kind: "dug-in", level: 2, roll: -4 })).toBe(t("card.dieWorks", { level: "2" }));
    expect(
      named({ factionId: north, kind: "faction", modifierId: "m", name: "Local support", role: "defence", roll: -1 })
    ).toBe("Local support");
    expect(
      named({ kind: "unit-bonus", points: 3, role: "attack", roll: 1, unitTypeId: "artillery-group" as never })
    ).toBe(t("card.roll.forAttackers", { name: "Artillery group" }));
    expect(
      named({ kind: "unit-bonus", points: 3, role: "defence", roll: -1, unitTypeId: "artillery-group" as never })
    ).toBe(t("card.roll.forDefenders", { name: "Artillery group" }));
    expect(named({ kind: "pass", name: "Pajares", roll: -2 })).toBe(t("card.roll.pass", { name: "Pajares pass" }));
    expect(
      named({ factionId: north, kind: "air-support", role: "attack", roll: 6, unitIds: [unit("a"), unit("b")] })
    ).toBe(t("air.ledgerSupportCount", { count: 2 }));
    expect(named({ factionId: north, kind: "air-support", role: "defence", roll: -3, unitIds: [] })).toBe(
      "Defenders' Air Support" // wording-ok: air result names come from the scenario data
    );
    expect(named({ kind: "barricades", roll: -1 })).toBe(t("common.mod.barricades"));
  });

  it("sums its rows, without the effects that change nothing", () => {
    expect(
      rollLedger(scenario, [
        { kind: "barricades", roll: -1 },
        { kind: "dug-in", level: 0, roll: 0 },
        { kind: "odds-overflow", roll: 3 }
      ])
    ).toEqual({
      rows: [
        { label: t("common.mod.barricades"), value: -1 },
        { label: t("common.mod.beyond"), value: 3 }
      ],
      total: 2
    });
  });

  it("adds planned Air Support that an air battle decides as its average to tenths, with the results", () => {
    const ledger = { rows: [{ label: t("card.factBarricades"), value: -1 }], total: -1 };
    const air = {
      average: 3.75,
      modifier: { factionId: north, kind: "air-support", role: "attack", roll: 6, unitIds: [unit("a"), unit("b")] },
      results: [
        { aircraftLost: 1, chance: 0.15, name: "Defender commands the air", roll: 0, support: "defender" },
        { aircraftLost: 2, chance: 0.2, name: "Contested sky", roll: 0, support: "none" },
        { aircraftLost: 0, chance: 0.65, name: "Attacker holds the edge", roll: 6, support: "attacker" }
      ]
    } as unknown as PlannedAir;
    const shown = withPlannedAir(scenario, ledger, air);
    expect(shown.rows[1]).toMatchObject({
      label: "Air Support, 2 aircraft",
      note: t("air.ledgerAverage"),
      value: 3.8
    });
    expect(shown.total).toBe(2.8);
    expect(withPlannedAir(scenario, ledger, undefined)).toBe(ledger);
    expect(shown.rows[1]?.details?.lines).toEqual([
      t("air.ledgerResultLoss", {
        aircraft: t("common.aircraft", { count: 1 }),
        chance: "15%",
        gives: t("air.ledgerTheirs"),
        name: "Defender commands the air"
      }),
      t("air.ledgerResultLoss", {
        aircraft: t("common.aircraft", { count: 2 }),
        chance: "20%",
        gives: t("air.ledgerNone"),
        name: "Contested sky"
      }),
      t("air.ledgerResult", {
        chance: "65%",
        gives: t("air.ledgerYours", { roll: "+6" }),
        name: "Attacker holds the edge"
      })
    ]);
    const unopposed: PlannedAir = {
      average: 6,
      input: air.input,
      lossChance: 0,
      modifier: air.modifier,
      supportChance: 1
    };
    expect(withPlannedAir(scenario, ledger, unopposed)).toBe(ledger);
    render(<RollLedger {...shown} />);
    expect(screen.getByText(`(${t("air.ledgerAverage")})`)).toBeVisible();
    expect(screen.getByText(t("air.ledgerResults")).closest("details")).toHaveTextContent(
      "Defender commands the air, 15%: the defenders' Air Support" // wording-ok: air result names come from the scenario data
    );
  });

  it("shows plus in green and minus in red, the total last, and says when nothing changes the roll", () => {
    const { rerender } = render(
      <RollLedger
        rows={[
          { label: t("card.factBarricades"), value: -1 },
          { label: "Support", value: 1 }
        ]}
        total={0}
        totalLabel="Total known now"
      />
    );
    const table = screen.getByRole("table", { name: t("app.ledger.dieModifiers") });
    const cell = (name: string): HTMLElement =>
      within(within(table).getByRole("rowheader", { name }).closest("tr")!).getByRole("cell");
    expect(cell(t("card.factBarricades"))).toHaveAttribute("data-tone", "minus");
    expect(cell(t("card.factBarricades"))).toHaveTextContent("\u22121");
    expect(cell("Support")).toHaveAttribute("data-tone", "plus");
    expect(cell("Total known now")).toHaveAttribute("data-tone", "none");
    rerender(<RollLedger rows={[]} total={0} />);
    expect(screen.getByText(t("app.ledger.noChange"))).toBeVisible();
    expect(screen.getByRole("rowheader", { name: t("app.ledger.total") })).toBeVisible();
  });
});
