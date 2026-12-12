import { describe, expect, it } from "vitest";
import { messageArguments, type MessageKey, t } from "../../../main/i18n";
import { flavorSeed } from "../../../main/presentation/battle/text";
import { outcomeKeys, resultKeys } from "../../../main/presentation/report/outcomeKeys";
import {
  leftEmptyLine,
  leftEmptyLines,
  lineFits,
  outcomeLine,
  outcomePlaceholders,
  outcomeText,
  type OutcomePlaceholder,
  type OutcomeValues
} from "../../../main/presentation/report/outcomeText";
import "../../../main/i18n/en/dispatch";
import "../../../main/i18n/en/card";

const battle: OutcomeValues = { territory: "Aragón" };

/** Words a restrained dispatch about a real war's victims does not use, and names code must not hard-code. */
const banned =
  /massacre|slaughter|butcher|cut to pieces|execut|blood|corpse|atrocit|annihilat|extermina|wiped out|mown down|republican|nationalist|franco|\breds?\b|balance|popular resistance/i;
/** Things one era has and another does not: the same dispatch serves Spain 1936 and Europe 1805. */
const eraWords =
  /aircraft|\bair\b|plane|lorr|truck|motor|rail|train|tank|machine.?gun|radio|telegraph|wire|shell|grenade|mortar/i;
/** Words that say the attackers hold the place: only `taken` lines may use them. */
const claims = /\b(took|taken|occupied|now hold|held every road|changed hands|overrun|fallen)\b/i;

function supplied(names: readonly OutcomePlaceholder[]): OutcomeValues {
  return Object.fromEntries(names.map((name) => [name, name === "losses" ? 1480 : `<${name}>`]));
}

const english = (key: MessageKey): string => t(key);

describe("dispatch lines", () => {
  it("give every outcome a title and at least four lines from its required values alone", () => {
    for (const key of outcomeKeys) {
      const entry = outcomeText[key];
      expect(entry.title).toBe(t(entry.titleKey));
      expect(entry.title.length).toBeGreaterThan(0);
      const all = [...entry.lines, ...entry.taken];
      expect(new Set(all).size).toBe(all.length);
      expect(entry.lines.filter((line) => lineFits(line, supplied(entry.required))).length, key).toBeGreaterThanOrEqual(
        4
      );
    }
    expect(leftEmptyLines.filter((line) => lineFits(line, battle)).length).toBeGreaterThanOrEqual(4);
  });

  it("use only placeholders the presenter supplies for that key", () => {
    for (const key of outcomeKeys) {
      const { lines, optional, required, taken } = outcomeText[key];
      const allowed = new Set<string>([...required, ...optional]);
      for (const name of allowed) expect(outcomePlaceholders).toContain(name);
      for (const line of [...lines, ...taken]) {
        for (const name of messageArguments(line)) expect(allowed, `${key}: ${line}`).toContain(name);
      }
      for (const name of optional)
        expect(
          [...lines, ...taken].some((line) => messageArguments(line).includes(name)),
          `${key} {${name}}`
        ).toBe(true);
    }
  });

  it("keep the restrained dispatch tone, era-neutral, with no side named", () => {
    for (const key of outcomeKeys) {
      const { lines, taken, title } = outcomeText[key];
      expect(title).toMatch(/^[\x20-\x7e]+$/);
      for (const line of [...lines, ...taken, ...leftEmptyLines].map(english)) {
        expect(line).toMatch(/^[\x20-\x7e]+$/);
        expect(line, line).not.toMatch(banned);
        expect(line, line).not.toMatch(eraWords);
        expect(line, line).not.toMatch(/!|\s{2}|;/);
        expect(line, line).toMatch(/[.]$/);
        expect(
          messageArguments(line as MessageKey).filter((name) => name === "attacker" || name === "defender")
        ).toEqual([]);
      }
    }
  });

  it("say the attackers hold the place only in the lines kept for when they do", () => {
    for (const key of resultKeys) {
      for (const line of outcomeText[key].lines.map(english)) expect(line, line).not.toMatch(claims);
      for (const line of outcomeText[key].taken.map(english)) expect(line, line).toMatch(claims);
    }
    for (const line of leftEmptyLines.map(english)) expect(line, line).not.toMatch(claims);
  });
});

describe("outcomeLine", () => {
  it("fills placeholders, keeping accented names as given and counting men", () => {
    expect(outcomeLine("defender-eliminated", battle, 0)).toBe(
      t("dispatch.defenderEliminated.1", { territory: "Aragón" })
    );
    expect(outcomeLine("attacker-attrition", { ...battle, losses: 1480 }, 1)).toBe(
      "Repeated assaults on Aragón broke against prepared positions, at a cost of 1,480 men." // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    );
    expect(outcomeLine("attacker-attrition", { ...battle, losses: 1 }, 0)).toBe(
      t("dispatch.attackerAttrition.1", { losses: 1, territory: "Aragón" })
    );
  });

  it("picks deterministically from the seed, wrapping negative and large seeds", () => {
    const values = { territory: "León", unit: "Column" };
    const lines = [0, 1, 2, 3].map((seed) => outcomeLine("demoralized", values, seed));
    expect(new Set(lines).size).toBe(4);
    expect(outcomeLine("demoralized", values, 4)).toBe(lines[0]);
    expect(outcomeLine("demoralized", values, -1)).toBe(lines[3]);
    expect(outcomeLine("demoralized", values, Number.MAX_SAFE_INTEGER)).toBe(lines[Number.MAX_SAFE_INTEGER % 4]);
  });

  it("spreads one game's battles across every line, the same each time it is read", () => {
    const seeds = Array.from({ length: 40 }, (_, turn) =>
      Array.from({ length: 6 }, (_, index) => flavorSeed(0x5eed, turn + 1, index))
    ).flat();
    for (const key of outcomeKeys) {
      const values = supplied(outcomeText[key].required);
      const read = seeds.map((seed) => outcomeLine(key, values, seed));
      expect(seeds.map((seed) => outcomeLine(key, values, seed))).toEqual(read);
      const counts = [
        ...read.reduce((tally, line) => tally.set(line, (tally.get(line) ?? 0) + 1), new Map<string, number>()).values()
      ];
      const fitting = outcomeText[key].lines.filter((line) => lineFits(line, values)).length;
      expect(counts.length, key).toBe(fitting);
      // 240 battles over four or five lines: none is starved or hogs the report.
      for (const count of counts) expect(count, key).toBeGreaterThan(seeds.length / fitting / 2);
    }
  });

  it("chooses lines with optional placeholders only when their values are supplied", () => {
    const without = [0, 1, 2, 3, 4, 5].map((seed) => outcomeLine("dug-in", battle, seed));
    expect(without.every((line) => !line.includes("Cádiz"))).toBe(true);
    const withCity = [0, 1, 2, 3, 4].map((seed) => outcomeLine("dug-in", { ...battle, city: "Cádiz" }, seed));
    expect(withCity).toContain(t("dispatch.dugIn.city", { city: "Cádiz" }));
  });

  it("chooses the lines that say the place was taken only when it was", () => {
    const seeds = [0, 1, 2, 3, 4, 5, 6];
    expect(
      seeds.map((seed) => outcomeLine("defender-eliminated", battle, seed)).some((line) => claims.test(line))
    ).toBe(false);
    const taken = seeds.map((seed) => outcomeLine("defender-eliminated", { ...battle, city: "Zaragoza" }, seed, true));
    expect(taken).toContain(t("dispatch.defenderEliminated.taken", { territory: "Aragón" }));
    expect(taken).toContain(t("dispatch.defenderEliminated.takenCity", { city: "Zaragoza" }));
  });

  it("has lines of its own for a place left empty", () => {
    expect(new Set([0, 1, 2, 3].map((seed) => leftEmptyLine(battle, seed))).size).toBe(4);
    expect(leftEmptyLine(battle, 0)).toBe(t("dispatch.leftEmpty.1", { territory: "Aragón" }));
    expect(() => leftEmptyLine({}, 0)).toThrow('Outcome "left-empty" has no line for the values given.');
  });

  it("rejects missing required values and seeds that are not integers", () => {
    expect(() => outcomeLine("attacker-attrition", battle, 0)).toThrow('Outcome "attacker-attrition" needs {losses}.');
    expect(() => outcomeLine("recovered", {}, 0)).toThrow("needs {unit}, {territory}");
    for (const seed of [0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => outcomeLine("recovered", { territory: "León", unit: "Column" }, seed)).toThrow("is not an integer");
    }
  });
});
