import { describe, expect, it } from "vitest";
import { shippedRegistry } from "../support/support";
import type { ScenarioId } from "../../main/engine/types";
import { auditScenario, auditTolerance, crossSide, formatAudit, sizedSignature, worthOf } from "./priceAudit";

const scenarios = ["spanish-civil-war-1936", "third-coalition-1805"] as const;
const load = (id: string) => shippedRegistry().require(id as ScenarioId).scenario;
const print = process.env["AUDIT_PRINT"] === "1";

describe("price audit: every Manifest item against the price table", () => {
  for (const id of scenarios) {
    const scenario = load(id);
    const rows = auditScenario(scenario);

    it(`${id}: all ${String(rows.length)} items are priced, and none is outside ${String(auditTolerance * 100)}% of the table`, () => {
      if (print) process.stdout.write(`\nAUDIT-BEGIN\n${formatAudit(id, rows)}\nAUDIT-END\n`);
      expect(rows.length).toBe(scenario.manifest?.items.length);
      expect(rows.filter((row) => row.suggested === undefined).map((row) => row.id)).toEqual([]);
      expect(
        rows
          .filter((row) => row.outlier)
          .map((row) => `${row.id}: chosen ${String(row.chosen)}, suggested ${String(row.suggested)}`)
      ).toEqual([]);
    });

    it(`${id}: the same effect (kind, target, size) is priced within 15% on every side, or the note gives the reason`, () => {
      const groups = crossSide(scenario, sizedSignature);
      if (print)
        process.stdout.write(
          `\nCROSS-BEGIN\n${groups.map((group) => `${id}\t[${String(group.low)}..${String(group.high)}]\t${group.signature}\t${group.members.map((member) => `${member.id}=${String(member.chosen)}`).join(" ")}`).join("\n")}\nCROSS-END\n`
        );
      const byId = new Map((scenario.manifest?.items ?? []).map((item) => [item.id as string, item]));
      for (const group of groups) {
        for (const member of group.members.filter((entry) => entry.chosen < group.high)) {
          expect(
            byId.get(member.id)?.note ?? "",
            `${member.id} is dearer or cheaper than its twin without a reason`
          ).toMatch(/lowered|set at|hand adjustment/i);
        }
      }
    });

    it(`${id}: a shared item has one price for everyone who can take it`, () => {
      const items = scenario.manifest?.items ?? [];
      for (const item of items.filter((entry) => entry.kind === "common" || entry.kind === "contested")) {
        expect(worthOf(item.cost), item.id).toBeGreaterThan(0);
        expect(
          item.id.startsWith("rivalry-") || item.kind === "common" || id === "spanish-civil-war-1936",
          item.id
        ).toBe(true);
      }
      // No two common or contested items hold the same name: a name is one price.
      const names = items
        .filter((entry) => entry.kind === "common" || entry.kind === "contested")
        .map((entry) => entry.name);
      expect(new Set(names).size).toBe(names.length);
    });
  }

  it("a recruit slot is priced once for each territory the effect names (the engine gives +extra in each)", () => {
    const scenario = load("third-coalition-1805");
    const item = scenario.manifest?.items.find((entry) => entry.id === "ottoman-empire-trust-the-pashas");
    expect(item?.effects[0]).toMatchObject({ kind: "recruit-slots", territoryIds: ["egypt", "syria", "albania"] });
    expect(worthOf(item?.cost ?? {})).toBe(14);
  });
});
