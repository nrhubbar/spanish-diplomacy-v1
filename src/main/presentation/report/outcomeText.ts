import { type MessageKey, t } from "../../i18n";
import { dispatch } from "../../i18n/en/dispatch";
import { argumentNames } from "../../i18n/format";
import type { OutcomeKey } from "./outcomeKeys";

/**
 * Which field dispatch may be written for a battle result or unit status. The words are in the
 * `dispatch` catalog (`i18n/en/dispatch.ts`); every name arrives through a placeholder, so place
 * names keep their own spelling and no scenario is named in code.
 *
 * Each outcome has at least four lines that need only its required values, so the report reads
 * differently from battle to battle. Which one is chosen depends on a seed from the game, the
 * turn and the battle (`battleText.ts`), never on chance.
 */

export const outcomePlaceholders = ["unit", "territory", "city", "origin", "retreat", "losses"] as const;

export type OutcomePlaceholder = (typeof outcomePlaceholders)[number];

/** A dispatch line's key. */
export type DispatchKey = keyof typeof dispatch;

/** Values the presenter supplies, by placeholder. `losses` is a number of men. */
export type OutcomeValues = Partial<Readonly<Record<OutcomePlaceholder, string | number>>>;

export interface OutcomeTextEntry {
  /** A short name for the outcome, for headings and accessible labels, in the current language. */
  readonly title: string;
  readonly titleKey: MessageKey;
  /** Placeholders the presenter always supplies for this key. */
  readonly required: readonly OutcomePlaceholder[];
  /** Placeholders supplied only when they apply; lines using them are chosen only then. */
  readonly optional: readonly OutcomePlaceholder[];
  /** Lines true whoever holds the place afterwards. */
  readonly lines: readonly DispatchKey[];
  /** Lines that say the attackers took or hold the place: chosen only when they did. */
  readonly taken: readonly DispatchKey[];
}

function entry(
  titleKey: MessageKey,
  required: readonly OutcomePlaceholder[],
  optional: readonly OutcomePlaceholder[],
  lines: readonly DispatchKey[],
  taken: readonly DispatchKey[] = []
): OutcomeTextEntry {
  return {
    get title() {
      return t(titleKey);
    },
    lines,
    optional,
    required,
    taken,
    titleKey
  };
}

const battle = ["territory"] as const satisfies readonly OutcomePlaceholder[];
const costly = ["territory", "losses"] as const satisfies readonly OutcomePlaceholder[];
const unitStatus = ["unit", "territory"] as const satisfies readonly OutcomePlaceholder[];

export const outcomeText: Readonly<Record<OutcomeKey, OutcomeTextEntry>> = {
  "attacker-eliminated": entry(
    "dispatch.attackerEliminated.title",
    battle,
    ["city"],
    [
      "dispatch.attackerEliminated.1",
      "dispatch.attackerEliminated.2",
      "dispatch.attackerEliminated.3",
      "dispatch.attackerEliminated.4",
      "dispatch.attackerEliminated.5",
      "dispatch.attackerEliminated.city"
    ]
  ),
  "attacker-attrition": entry(
    "dispatch.attackerAttrition.title",
    costly,
    ["city", "origin"],
    [
      "dispatch.attackerAttrition.1",
      "dispatch.attackerAttrition.2",
      "dispatch.attackerAttrition.3",
      "dispatch.attackerAttrition.4",
      "dispatch.attackerAttrition.city",
      "dispatch.attackerAttrition.cityOrigin"
    ]
  ),
  "attacker-demoralized": entry(
    "dispatch.attackerDemoralized.title",
    battle,
    ["city", "origin"],
    [
      "dispatch.attackerDemoralized.1",
      "dispatch.attackerDemoralized.2",
      "dispatch.attackerDemoralized.3",
      "dispatch.attackerDemoralized.4",
      "dispatch.attackerDemoralized.cityOrigin"
    ]
  ),
  "both-demoralized": entry(
    "dispatch.bothDemoralized.title",
    battle,
    ["city"],
    [
      "dispatch.bothDemoralized.1",
      "dispatch.bothDemoralized.2",
      "dispatch.bothDemoralized.3",
      "dispatch.bothDemoralized.4",
      "dispatch.bothDemoralized.city"
    ]
  ),
  "defender-demoralized": entry(
    "dispatch.defenderDemoralized.title",
    battle,
    ["retreat"],
    [
      "dispatch.defenderDemoralized.1",
      "dispatch.defenderDemoralized.2",
      "dispatch.defenderDemoralized.3",
      "dispatch.defenderDemoralized.4",
      "dispatch.defenderDemoralized.retreat"
    ],
    ["dispatch.defenderDemoralized.taken"]
  ),
  "defender-exchange": entry(
    "dispatch.defenderExchange.title",
    costly,
    ["city"],
    [
      "dispatch.defenderExchange.1",
      "dispatch.defenderExchange.2",
      "dispatch.defenderExchange.3",
      "dispatch.defenderExchange.4"
    ],
    ["dispatch.defenderExchange.taken", "dispatch.defenderExchange.taken2", "dispatch.defenderExchange.takenCity"]
  ),
  "defender-eliminated": entry(
    "dispatch.defenderEliminated.title",
    battle,
    ["city"],
    [
      "dispatch.defenderEliminated.1",
      "dispatch.defenderEliminated.2",
      "dispatch.defenderEliminated.3",
      "dispatch.defenderEliminated.4"
    ],
    ["dispatch.defenderEliminated.taken", "dispatch.defenderEliminated.taken2", "dispatch.defenderEliminated.takenCity"]
  ),
  demoralized: entry(
    "dispatch.demoralized.title",
    unitStatus,
    [],
    ["dispatch.demoralized.1", "dispatch.demoralized.2", "dispatch.demoralized.3", "dispatch.demoralized.4"]
  ),
  "dug-in": entry(
    "dispatch.dugIn.title",
    battle,
    ["city"],
    ["dispatch.dugIn.1", "dispatch.dugIn.2", "dispatch.dugIn.3", "dispatch.dugIn.4", "dispatch.dugIn.city"]
  ),
  recovered: entry(
    "dispatch.recovered.title",
    unitStatus,
    [],
    ["dispatch.recovered.1", "dispatch.recovered.2", "dispatch.recovered.3", "dispatch.recovered.4"]
  ),
  "reinforcement-arrived": entry(
    "dispatch.reinforcementArrived.title",
    unitStatus,
    ["origin"],
    [
      "dispatch.reinforcementArrived.1",
      "dispatch.reinforcementArrived.2",
      "dispatch.reinforcementArrived.3",
      "dispatch.reinforcementArrived.4",
      "dispatch.reinforcementArrived.origin"
    ]
  ),
  surrendered: entry(
    "dispatch.surrendered.title",
    unitStatus,
    [],
    ["dispatch.surrendered.1", "dispatch.surrendered.2", "dispatch.surrendered.3", "dispatch.surrendered.4"]
  )
};

/** Lines for a place cleared of its defenders where no attacker was left to hold it. */
export const leftEmptyLines: readonly DispatchKey[] = [
  "dispatch.leftEmpty.1",
  "dispatch.leftEmpty.2",
  "dispatch.leftEmpty.3",
  "dispatch.leftEmpty.4"
];

function isPlaceholder(name: string): name is OutcomePlaceholder {
  return outcomePlaceholders.some((placeholder) => placeholder === name);
}

/** Whether every value a line needs is supplied. */
export function lineFits(line: DispatchKey, values: OutcomeValues): boolean {
  // Read from English, so a translation never changes which line a battle gets.
  return argumentNames(dispatch[line]).every((name) => isPlaceholder(name) && values[name] !== undefined);
}

/** One of the lines that fit the values, picked by seed (wrapping negative and large seeds), filled. */
function pick(what: string, lines: readonly DispatchKey[], values: OutcomeValues, seed: number): string {
  if (!Number.isSafeInteger(seed)) throw new Error(`Outcome line seed ${String(seed)} is not an integer.`);
  const usable = lines.filter((line) => lineFits(line, values));
  const line = usable[((seed % usable.length) + usable.length) % usable.length];
  if (line === undefined) throw new Error(`Outcome "${what}" has no line for the values given.`);
  return t(line, values);
}

/**
 * One filled line for an outcome. Lines whose optional placeholders are not all supplied are
 * skipped, and lines that say the attackers hold the place are used only when `taken`; the rest
 * are picked by `seed`, so the same battle always reads the same, in play and in replays.
 */
export function outcomeLine(key: OutcomeKey, values: OutcomeValues, seed: number, taken = false): string {
  const entry = outcomeText[key];
  const missing = entry.required.filter((name) => values[name] === undefined);
  if (missing.length > 0) throw new Error(`Outcome "${key}" needs ${missing.map((name) => `{${name}}`).join(", ")}.`);
  return pick(key, taken ? [...entry.lines, ...entry.taken] : entry.lines, values, seed);
}

/** One filled line for a place left empty: `values` needs `territory`. */
export function leftEmptyLine(values: OutcomeValues, seed: number): string {
  return pick("left-empty", leftEmptyLines, values, seed);
}
