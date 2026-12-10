import { suggestedItemPrice, priceTolerance } from "../manifest/content/support";
import type { ManifestItem, Scenario } from "../../main/engine/types";
import { DEFAULT_PRICE_CONSTANTS } from "../../main/engine/economy/pricing";

/**
 * The price audit: every Manifest item of a scenario, its chosen
 * price against the price table's suggestion for its effects. Pure; the test asserts on it and
 * `scripts/audit-prices.mjs` prints it.
 */

export interface AuditRow {
  readonly id: string;
  readonly kind: string;
  readonly sides: string;
  readonly effects: string;
  readonly chosen: number;
  /** Undefined when the table cannot price the item (it has no effects). */
  readonly suggested: number | undefined;
  /** chosen / suggested */
  readonly ratio: number | undefined;
  /** Over or under by more than the tolerance (a price of 0 or a missing suggestion is an outlier). */
  readonly outlier: boolean;
  readonly setback: boolean;
  readonly note: string;
}

export const auditTolerance = priceTolerance;
export const worthOf = (cost: Readonly<Record<string, number>>): number =>
  (cost["funds"] ?? 0) + (cost["manpower"] ?? 0) * DEFAULT_PRICE_CONSTANTS.manpowerFunds;

/** Items the table can price: every effect kind but `unlocks-recruit` (no input in the helper). */
export function auditScenario(scenario: Scenario): readonly AuditRow[] {
  const items: readonly ManifestItem[] = scenario.manifest?.items ?? [];
  return items.map((item) => {
    const chosen = worthOf(item.cost);
    let suggested: number | undefined;
    try {
      suggested = suggestedItemPrice(scenario, item);
    } catch {
      suggested = undefined;
    }
    const ratio = suggested === undefined || suggested === 0 ? undefined : chosen / suggested;
    const outlier = suggested === undefined || Math.abs(chosen - suggested) > auditTolerance * suggested + 1e-9;
    return {
      chosen,
      effects: item.effects.map((effect) => effect.kind).join("+"),
      id: item.id,
      kind: item.kind + (item.setback ? "/setback" : ""),
      note: item.note ?? "",
      outlier,
      ratio,
      setback: item.setback,
      sides:
        item.factions === undefined
          ? "all"
          : item.factions.length > 3
            ? `${String(item.factions.length)} sides`
            : item.factions.join(","),
      suggested
    };
  });
}

export interface SideGroup {
  readonly signature: string;
  readonly members: readonly { readonly id: string; readonly chosen: number; readonly sides: string }[];
  readonly low: number;
  readonly high: number;
}

/**
 * The same effect (kind, target, size) priced differently on different sides: items grouped by their full effect
 * (signature with sizes), kept when the dearest costs more than `spread` over the cheapest.
 */
export function crossSide(
  scenario: Scenario,
  sizeKey: (item: ManifestItem) => string,
  spread = 0.15
): readonly SideGroup[] {
  const groups = new Map<string, ManifestItem[]>();
  for (const item of scenario.manifest?.items ?? []) {
    const key = sizeKey(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const out: SideGroup[] = [];
  for (const [signature, members] of groups) {
    if (members.length < 2) continue;
    const prices = members.map((item) => worthOf(item.cost));
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    if (high - low > spread * low + 1e-9) {
      out.push({
        high,
        low,
        members: members.map((item) => ({
          chosen: worthOf(item.cost),
          id: item.id,
          sides: item.factions?.join(",") ?? "all"
        })),
        signature
      });
    }
  }
  return out;
}

/** An effect with its size but not its place: kind, target, numbers; territories counted, not named. */
export function sizedSignature(item: ManifestItem): string {
  return item.effects
    .map((effect) => {
      const parts: string[] = [effect.kind];
      for (const [key, value] of Object.entries(effect).sort(([a], [b]) => (a < b ? -1 : 1))) {
        if (key === "kind") continue;
        if (key === "territoryIds" || key === "at")
          parts.push(`${key}#${String((value as readonly unknown[]).length)}`);
        else parts.push(`${key}=${JSON.stringify(value)}`);
      }
      return parts.join(" ");
    })
    .sort()
    .join(" | ");
}

/** The audit as tab-separated lines for the script; `scenarioId` first. */
export function formatAudit(scenarioId: string, rows: readonly AuditRow[]): string {
  const head = ["scenario", "item", "kind", "sides", "effects", "chosen", "suggested", "ratio", "verdict"].join("\t");
  const lines = rows.map((row) =>
    [
      scenarioId,
      row.id,
      row.kind,
      row.sides,
      row.effects,
      String(row.chosen),
      row.suggested === undefined ? "?" : String(row.suggested),
      row.ratio === undefined ? "?" : row.ratio.toFixed(2),
      row.outlier ? "OUTLIER" : (row.ratio ?? 1) < 0.9 ? "under" : (row.ratio ?? 1) > 1.1 ? "over" : "ok"
    ].join("\t")
  );
  return [head, ...lines].join("\n");
}
