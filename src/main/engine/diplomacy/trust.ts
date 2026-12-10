import type { Breach, DiplomacyState, FactionId, LedgerEntry, TrustLedger, TrustRules } from "../types";

/**
 * The trust ledger: one number from 0 to 100 for each pair and direction
 * (`truster>trusted`), moved by named entries. The numbers are public. Only values that differ from
 * their start are kept, and only the latest `keepEntries` entries, so the whole of it stays small
 * however long the game runs.
 */

export const pairKey = (truster: FactionId, trusted: FactionId): string => `${truster}>${trusted}`;
export const warPair = (a: FactionId, b: FactionId): readonly [FactionId, FactionId] => (a < b ? [a, b] : [b, a]);

export const atWar = (diplomacy: Pick<DiplomacyState, "wars">, a: FactionId, b: FactionId): boolean => {
  const [x, y] = warPair(a, b);
  return (diplomacy.wars ?? []).some(([first, second]) => first === x && second === y);
};

const startOf = (rules: TrustRules, truster: FactionId, trusted: FactionId): number =>
  rules.start.find((entry) => entry.from === truster && entry.to === trusted)?.value ?? rules.base;

/** How much `truster` trusts `trusted` now. */
export function trustOf(
  rules: TrustRules,
  diplomacy: Pick<DiplomacyState, "trust">,
  truster: FactionId,
  trusted: FactionId
): number {
  return diplomacy.trust?.values[pairKey(truster, trusted)] ?? startOf(rules, truster, trusted);
}

/** Whether a side treats the other as a rival, in the scenario's data. */
const rival = (rules: TrustRules, a: FactionId, b: FactionId): boolean =>
  rules.rivals.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/**
 * How one side stands toward another, from -1 (at war with it, or its rival) to +1 (in a public
 * pact with it, its ally), else 0. Read from public facts only, so a secret pact moves nothing.
 */
export function stance(rules: TrustRules, diplomacy: DiplomacyState, from: FactionId, toward: FactionId): -1 | 0 | 1 {
  if (atWar(diplomacy, from, toward) || rival(rules, from, toward)) return -1;
  return (diplomacy.pacts ?? []).some(
    (pact) => pact.secret !== true && pact.members.includes(from) && pact.members.includes(toward)
  )
    ? 1
    : 0;
}

const clamp = (value: number): number => Math.min(100, Math.max(0, value));

/** A ledger being changed during one step; `close` gives back the saved form. */
export class Ledger {
  private readonly values: Record<string, number>;
  private entries: LedgerEntry[];

  constructor(
    private readonly rules: TrustRules,
    saved: TrustLedger | undefined
  ) {
    this.values = { ...saved?.values };
    this.entries = [...(saved?.entries ?? [])];
  }

  get(truster: FactionId, trusted: FactionId): number {
    return this.values[pairKey(truster, trusted)] ?? startOf(this.rules, truster, trusted);
  }

  /** Moves a pair's trust, never past `ceiling` when raising it. */
  add(truster: FactionId, trusted: FactionId, change: number, ceiling = 100): void {
    const now = this.get(truster, trusted);
    if (change > 0 && now >= ceiling) return;
    this.values[pairKey(truster, trusted)] = clamp(change > 0 ? Math.min(ceiling, now + change) : now + change);
  }

  note(entry: LedgerEntry): void {
    this.entries.push(entry);
  }

  /** Each pair, and every start value, moves `drift` toward the base. */
  drift(): void {
    const { base, drift } = this.rules;
    const keys = new Set([
      ...Object.keys(this.values),
      ...this.rules.start.map((entry) => pairKey(entry.from, entry.to))
    ]);
    for (const key of keys) {
      const [truster, trusted] = key.split(">") as [FactionId, FactionId];
      const now = this.get(truster, trusted);
      this.values[key] = now < base ? Math.min(base, now + drift) : Math.max(base, now - drift);
    }
  }

  /**
   * One promise-breaking. A secret breach costs only its victims, exactly `broke.victim`, and a
   * secret pact's notice exactly `notice`: the ledger's numbers are public, so a watcher can see a
   * pair's trust move by exactly that and guess a secret agreement stood between them. The entry's
   * words and the sides' stance are not shown, so the cause stays unnamed. This is the stated rule.
   * Here: the victims lose `broke.victim`, every other side moves by its stance toward each victim. */
  breach(diplomacy: DiplomacyState, factions: readonly FactionId[], breach: Breach): void {
    const { broke } = this.rules;
    for (const victim of breach.against) {
      this.add(victim, breach.breaker, -broke.victim);
      this.note({
        breach: breach.kind,
        change: -broke.victim,
        from: breach.breaker,
        kind: "broke",
        ref: breach.ref,
        ...(breach.secret === true ? { secret: true as const } : {}),
        to: victim,
        turn: breach.turn
      });
      if (breach.secret === true) continue;
      for (const other of factions) {
        if (other === breach.breaker || breach.against.includes(other)) continue;
        this.add(other, breach.breaker, -broke.others * stance(this.rules, diplomacy, other, victim));
      }
    }
  }

  close(): TrustLedger | undefined {
    const values = Object.fromEntries(
      Object.entries(this.values).filter(([key, value]) => {
        const [truster, trusted] = key.split(">") as [FactionId, FactionId];
        return value !== startOf(this.rules, truster, trusted);
      })
    );
    const entries = this.entries.slice(-this.rules.keepEntries);
    return entries.length === 0 && Object.keys(values).length === 0 ? undefined : { entries, values };
  }
}
