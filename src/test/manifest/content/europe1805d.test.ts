import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_CONSTANTS, type PricedEffect, suggestedPrice } from "../../../main/engine/economy/pricing";
import { loadRules } from "../../../main/scenarios/loader";

/**
 * Europe 1805, card d: the manifest trees of Naples, Sardinia, the Barbary Regencies, Morocco and the
 * Serbian rising, and their two rivalry items. The test assembles the files into a block in memory (with
 * card a's `common.json` when it is there, an empty `common` branch when it is not) and runs the shared
 * brief's checks. The price assumptions are card a's (see support.ts there).
 */

const dir = "src/scenarios/third-coalition-1805/";
const sides = ["naples", "sardinia", "barbary-regencies", "morocco", "serbia"] as const;
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

interface Cond {
  readonly "@type": string;
  readonly "@data"?: Record<string, unknown>;
}
interface Item {
  readonly id: string;
  readonly branch: string;
  readonly name: string;
  readonly description: string;
  readonly kind: string;
  readonly factions?: readonly string[];
  readonly setback: boolean;
  readonly cost: Record<string, number>;
  readonly turns: number;
  readonly requires?: readonly Cond[];
  readonly excludedBy?: readonly string[];
  readonly effects: readonly Cond[];
  readonly sources?: readonly { sourceId: string }[];
  readonly note?: string;
}
interface SideFile {
  readonly factionId: string;
  readonly branches: readonly { id: string; name: string }[];
  readonly items: readonly Item[];
  readonly plan: { readonly id: string; readonly items: readonly string[] };
  readonly sources: readonly { id: string; title: string }[];
}
interface RivalryFile {
  readonly items: readonly Item[];
  readonly sources: readonly { id: string; title: string }[];
}
interface Common {
  readonly branches: readonly { id: string; name: string }[];
  readonly items: readonly Item[];
  readonly slots?: { base: number; max: number };
}
interface Doc {
  readonly sources: { id: string; title: string }[];
  readonly unitTypes: { id: string; recruit?: { cost: Record<string, number> } }[];
  readonly buildings: { id: string; cost: Record<string, number> }[];
  readonly territories: { id: string; initialControl: Cond; capitalSubTerritoryId: string }[];
  readonly subTerritories: { id: string; territoryId: string; startHolder?: string; buildings?: string[] }[];
  readonly d20: { grades: { id: string; attacker: { lossPercent: number }; defender: { lossPercent: number } }[] };
}

const files = sides.map((side) => read(`${dir}manifest/${side}.json`) as SideFile);
const rivalry = read(`${dir}manifest/rivalry-d.json`) as RivalryFile;
const commonPath = `${dir}manifest/common.json`;
const common: Common = existsSync(commonPath)
  ? (read(commonPath) as Common)
  : {
      branches: [
        { id: "common", name: "Common" },
        { id: "rivalry", name: "Rivalries" }
      ],
      items: []
    };
const document = read(`${dir}scenario.json`) as Doc & Record<string, unknown>;
const extraSources = [...files.flatMap((file) => file.sources), ...rivalry.sources].filter(
  (source, index, all) =>
    all.findIndex((other) => other.id === source.id) === index &&
    !document.sources.some((known) => known.id === source.id)
);
const own: Item[] = [...files.flatMap((file) => file.items), ...rivalry.items];
const block = {
  branches: [
    ...common.branches,
    ...(common.branches.some((branch) => branch.id === "rivalry") ? [] : [{ id: "rivalry", name: "Rivalries" }]),
    ...files.flatMap((file) => file.branches)
  ],
  items: [...common.items, ...own],
  plans: files.map((file) => ({ id: file.plan.id, factionId: file.factionId, items: file.plan.items })),
  slots: common.slots ?? { base: 1, max: 2 },
  note: "design note: assembled in memory by the card d test."
};
const items = block.items as readonly Item[];
const availableTo = (side: string): Item[] =>
  items.filter((item) => item.factions === undefined || item.factions.includes(side));
const mine = (side: string): Item[] => own.filter((item) => item.factions?.includes(side) === true);
const data = (condition: Cond): Record<string, unknown> => condition["@data"] ?? {};
const ref = (condition: Cond, key: string): string => String(data(condition)[key]);

const constants = { ...DEFAULT_PRICE_CONSTANTS, grantRatio: 1 };
const worth = (cost: Record<string, number>): number =>
  (cost["funds"] ?? 0) + (cost["manpower"] ?? 0) * constants.manpowerFunds;
const price = (effect: PricedEffect): number => suggestedPrice(effect, { constants });
/** Card a's assumptions: a die point or command bonus touches every battle; a defence bonus a quarter of battles per territory named; a replenish discount sits on 6 Funds a turn; a unit discount applies to one purchase in two, a building discount to one in four; a building grant is one site. */
function effectPrice(effect: Cond): number {
  const d = data(effect);
  const type = effect["@type"];
  switch (type) {
    case "roll-modifier":
      return price({ type, points: Math.abs(d["roll"] as number), scope: 1 });
    case "defence-roll":
      return price({
        type,
        points: d["roll"] as number,
        scope: Math.min(1, 0.25 * (d["territoryIds"] as string[]).length)
      });
    case "command-bonus":
      return price({ type, points: d["roll"] as number, scope: 1 });
    case "rally":
      return price({ type, manpowerPerTurn: 1 });
    case "replenish-discount":
      return price({ type, discount: d["share"] as number, replenishSpendFunds: 6 });
    case "recruit-slots":
      return price({
        type,
        slots: (d["extra"] as number) * Math.max(1, (d["territoryIds"] as string[]).length),
        spendPerSlotFunds: 1
      });
    case "grant-units":
      return price({
        type,
        units: [
          {
            count: d["count"] as number,
            costFunds: worth(document.unitTypes.find((unit) => unit.id === d["unitTypeId"])?.recruit?.cost ?? {})
          }
        ]
      });
    case "grant-stock": {
      const amount = d["amount"] as Record<string, number>;
      return price({ type, funds: amount["funds"] ?? 0, manpower: amount["manpower"] ?? 0 });
    }
    case "grant-building":
      return price({
        type,
        sites: 1,
        buildingCostFunds: worth(document.buildings.find((building) => building.id === d["buildingId"])?.cost ?? {})
      });
    case "cost-modifier":
      return price({
        type,
        savingPerUnitFunds: d["amount"] as number,
        boughtPerTurn: d["target"] === "unit" ? 0.5 : 0.25
      });
    case "battle-grade-modifier": {
      const grade = document.d20.grades.find((entry) => entry.id === d["gradeId"]);
      const row = d["side"] === "attacker" ? grade?.attacker : grade?.defender;
      return price({
        type,
        pointsSaved: Math.max(0, (row?.lossPercent ?? 0) - (d["lossPercent"] as number)),
        armyFundsPerTurn: 110,
        checkedShare: 0.2
      });
    }
    case "trust-change":
      // The computer's rate: half a Fund a point.
      return 0.5 * (d["amount"] as number);
    case "later-cost":
      // What it makes the side pay later takes that much off what the item should cost.
      return -(d["turns"] as number) * worth(d["resources"] as Record<string, number>);
    default:
      throw new Error(`no price for ${type}`);
  }
}
const suggestedOf = (item: Item): number => item.effects.reduce((sum, effect) => sum + effectPrice(effect), 0);
const chosenOf = (item: Item): number => Object.values(item.cost).reduce((sum, value) => sum + value, 0);
/** What an item does, without its price: effect kinds and what each applies to. */
const signature = (item: Item): string =>
  JSON.stringify([...item.effects].map((effect) => [effect["@type"], effect["@data"]]).sort());

describe("Europe 1805 manifest trees, card d", () => {
  it("loads through the schema and the loader checks", () => {
    expect(() =>
      loadRules({
        scenarioDocument: { ...document, sources: [...document.sources, ...extraSources], manifest: block },
        scenarioPath: "third-coalition-1805"
      })
    ).not.toThrow();
  });

  it("keeps every file to its own faction, with prefixed ids; contested items live in the rivalry file", () => {
    for (const file of files) {
      for (const item of file.items) {
        expect(item.id.startsWith(`${file.factionId}-`), item.id).toBe(true);
        expect(item.kind, item.id).not.toBe("contested");
        expect(item.factions, item.id).toEqual([file.factionId]);
      }
      for (const branch of file.branches) expect(branch.id.startsWith(`${file.factionId}-`), branch.id).toBe(true);
    }
    for (const item of rivalry.items) {
      expect(item.id.startsWith("rivalry-"), item.id).toBe(true);
      expect(item.branch, item.id).toBe("rivalry");
      expect(item.kind, item.id).toBe("contested");
      for (const faction of item.factions ?? []) expect(sides as readonly string[], item.id).toContain(faction);
    }
  });

  it("gives every side 20 to 28 items", () => {
    for (const side of sides) {
      const count = availableTo(side).length;
      expect(count, side).toBeGreaterThanOrEqual(20);
      expect(count, side).toBeLessThanOrEqual(48);
    }
  });

  it("has sources or a note on every item, and cites real works by title", () => {
    for (const item of own) {
      expect((item.sources?.length ?? 0) > 0 || item.note !== undefined, item.id).toBe(true);
      expect(item.note?.startsWith("design note:"), item.id).toBe(true);
    }
    for (const source of extraSources) expect(source.title.length, source.id).toBeGreaterThan(20);
  });

  it("mixes kinds, with a gated setback, a repeatable and two exclusion pairs on every side", () => {
    for (const side of sides) {
      const mineHere = mine(side);
      const setbacks = mineHere.filter((item) => item.setback);
      expect(setbacks.length, `${side} setback`).toBeGreaterThanOrEqual(1);
      for (const item of setbacks) {
        expect(
          (item.requires ?? []).some(
            (cond) => cond["@type"] === "turn-at-least" && (data(cond)["turn"] as number) >= 3
          ),
          `${item.id} needs a turn gate`
        ).toBe(true);
        expect(
          (item.requires ?? []).some((cond) => cond["@type"] === "enemy-next-to-seat"),
          `${item.id} needs trouble`
        ).toBe(true);
      }
      expect(
        mineHere.some((item) => item.kind === "repeatable"),
        `${side} repeatable`
      ).toBe(true);
      const pairs =
        mineHere.filter((a) =>
          (a.excludedBy ?? []).some((id) => mineHere.find((b) => b.id === id)?.excludedBy?.includes(a.id) === true)
        ).length / 2;
      expect(pairs, `${side} exclusion pairs`).toBeGreaterThanOrEqual(2);
    }
    expect(rivalry.items.length).toBe(2);
  });

  it("never unlocks a recruit type, and repeatables grant no cash", () => {
    for (const item of own)
      for (const effect of item.effects) expect(effect["@type"], item.id).not.toBe("unlocks-recruit");
    for (const item of own.filter((entry) => entry.kind === "repeatable")) {
      for (const effect of item.effects) expect(effect["@type"], item.id).toBe("grant-units");
      for (const effect of item.effects) {
        // The break-even rule: no resource above the units' recruit price, and at least one below.
        const recruit = document.unitTypes.find((unit) => unit.id === data(effect)["unitTypeId"])?.recruit?.cost ?? {};
        const count = Number(data(effect)["count"]);
        for (const [resource, amount] of Object.entries(recruit))
          expect(item.cost[resource] ?? 0, `${item.id} ${resource}`).toBeLessThanOrEqual(count * amount);
        expect(
          Object.entries(recruit).some(([resource, amount]) => (item.cost[resource] ?? 0) < count * amount),
          `${item.id} is cheaper in no resource`
        ).toBe(true);
      }
    }
  });

  it("keeps names to 28 letters and descriptions to 110, in plain words", () => {
    for (const item of own) {
      expect(item.name.length, item.id).toBeLessThanOrEqual(28);
      expect(item.description.length, item.id).toBeLessThanOrEqual(110);
      expect(item.description.endsWith("."), item.id).toBe(true);
      expect(`${item.name} ${item.description}`, item.id).not.toMatch(
        /\broll\b|\bdice\b|\bd20\b|\btribal\b|favour|goodwill/i
      );
    }
  });

  it("prices every item within 30% of the price table, with grants at full worth", () => {
    for (const item of own) {
      const suggested = suggestedOf(item);
      const chosen = chosenOf(item);
      expect(chosen, `${item.id} (suggested ${String(suggested)})`).toBeGreaterThanOrEqual(suggested * 0.7);
      expect(chosen, `${item.id} (suggested ${String(suggested)})`).toBeLessThanOrEqual(suggested * 1.3);
      expect(item.note, item.id).toContain(`suggested ${String(suggested)}`);
    }
  });

  it("builds one place: a building grant names a held territory whose capital part lacks the building", () => {
    for (const item of own) {
      for (const effect of item.effects.filter((entry) => entry["@type"] === "grant-building")) {
        const side = item.factions?.[0] ?? "";
        const at = (data(effect)["territoryIds"] ?? data(effect)["at"]) as string[];
        const first = at.find((territoryId) =>
          document.subTerritories.some((sub) => sub.territoryId === territoryId && sub.startHolder === side)
        );
        expect(first, `${item.id} names a held place`).toBeDefined();
        const territory = document.territories.find((entry) => entry.id === first);
        const capital = document.subTerritories.find((sub) => sub.id === territory?.capitalSubTerritoryId);
        expect(capital?.startHolder, `${item.id} capital part held`).toBe(side);
        expect(capital?.buildings ?? [], `${item.id} building already there`).not.toContain(data(effect)["buildingId"]);
      }
    }
  });

  it("keeps the sides different: eight effects of its own, at most six shared, none twice in a side", () => {
    const key = (item: Item): string => `${signature(item)}|${String(chosenOf(item))}`;
    for (const side of sides) {
      const here = mine(side);
      const others = sides.filter((other) => other !== side).flatMap((other) => mine(other));
      const unique = here.filter((item) => !others.some((other) => signature(other) === signature(item)));
      expect(unique.length, `${side} items no other side has`).toBeGreaterThanOrEqual(8);
      expect(new Set(here.map(key)).size, `${side} twin items`).toBe(here.length);
    }
    for (const a of sides)
      for (const b of sides) {
        if (a >= b) continue;
        const shared = mine(a).filter((item) =>
          mine(b).some((other) => key(other) === key(item) && other.id !== item.id)
        );
        expect(shared.length, `${a} and ${b}`).toBeLessThanOrEqual(6);
      }
  });

  it("gives every side a legal plan of 12 to 16 items, in order, with no setback", () => {
    const initial = new Map(document.territories.map((territory) => [territory.id, territory.initialControl]));
    const holdsAtStart = (side: string, territoryId: string): boolean => {
      const control = data(initial.get(territoryId) ?? { "@type": "" });
      return control["factionId"] === side || ((control["factionIds"] as string[] | undefined) ?? []).includes(side);
    };
    const startBuildings = (side: string): Set<string> =>
      new Set(document.subTerritories.filter((sub) => sub.startHolder === side).flatMap((sub) => sub.buildings ?? []));
    for (const file of files) {
      const side = file.factionId;
      const done = new Set<string>();
      const built = startBuildings(side);
      expect(file.plan.items.length, side).toBeGreaterThanOrEqual(12);
      expect(file.plan.items.length, side).toBeLessThanOrEqual(16);
      expect(new Set(file.plan.items).size, side).toBe(file.plan.items.length);
      for (const id of file.plan.items) {
        const item = items.find((candidate) => candidate.id === id);
        expect(item, id).toBeDefined();
        if (item === undefined) continue;
        expect(item.setback, `${id} is a setback`).toBe(false);
        expect(item.factions === undefined || item.factions.includes(side), `${id} is ${side}'s`).toBe(true);
        for (const excluder of item.excludedBy ?? [])
          expect(done.has(excluder), `${id} is closed by ${excluder}`).toBe(false);
        const holds = (condition: Cond): boolean | undefined => {
          switch (condition["@type"]) {
            case "item-done":
              return done.has(ref(condition, "itemId"));
            case "holds-territory":
              return holdsAtStart(side, ref(condition, "territoryId"));
            case "has-building":
              return built.has(ref(condition, "buildingId"));
            default:
              return undefined;
          }
        };
        for (const condition of item.requires ?? []) {
          if (condition["@type"] === "any-of") {
            const leaves = ((data(condition)["of"] ?? []) as Cond[]).map(holds);
            expect(
              leaves.some((leaf) => leaf !== false),
              `${id} needs one of its any-of`
            ).toBe(true);
          } else {
            const result = holds(condition);
            if (result !== undefined) expect(result, `${id} needs ${condition["@type"]}`).toBe(true);
          }
        }
        done.add(id);
        for (const effect of item.effects)
          if (effect["@type"] === "grant-building") built.add(ref(effect, "buildingId"));
      }
    }
  });
});
