import type { English } from "./en";
import { argumentNames, formatMessage, type FormatContext, type Params } from "./format";
import { localeLoaders, type Translation } from "./locales";

/**
 * The game's words. Every string a player reads comes from a catalog through `t`; presentation
 * calls `t`, components call `useT` (`./useT.ts`). Conventions: `./README.md`; words: `./glossary.md`.
 *
 * English is split by area (`en/<area>.ts`), and each area's catalog joins the table when a
 * module that uses it imports it, so its words load in the same chunk as the code that shows them.
 * Other languages load whole, when chosen (`locales.ts`).
 */

export type Locale = "en";

/** Every key of the English catalog. */
export type MessageKey = keyof English;

export type { Params, Translation };

/** English, by key, for every area imported so far. */
const english: Record<string, string> = {};
let translation: Translation = {};
let locale: Locale = "en";
const listeners = new Set<() => void>();

/** British English for "en": the spelling the catalogs use, and "1,480" for numbers. */
function tagOf(name: string): string {
  return name === "en" ? "en-GB" : name;
}

function formatters(tag: string) {
  const plurals = new Intl.PluralRules(tag);
  const numbers = new Map<string, Intl.NumberFormat>();
  const numberFormat = (options: Intl.NumberFormatOptions = {}): Intl.NumberFormat => {
    const id = JSON.stringify(options);
    const known = numbers.get(id);
    if (known !== undefined) return known;
    const made = new Intl.NumberFormat(tag, options);
    numbers.set(id, made);
    return made;
  };
  const context: FormatContext = {
    number: (value) => numberFormat().format(value),
    plural: (value) => plurals.select(value)
  };
  return {
    context,
    either: new Intl.ListFormat(tag, { style: "long", type: "disjunction" }),
    list: new Intl.ListFormat(tag, { style: "long", type: "conjunction" }),
    numberFormat
  };
}

let current = formatters(tagOf(locale));

/** Adds an area's English catalog to the table. Each `en/<area>.ts` calls it once, as it loads. */
export function addMessages<const Catalog extends Readonly<Record<string, string>>>(catalog: Catalog): Catalog {
  Object.assign(english, catalog);
  return catalog;
}

/** The message for a key in the current language, unfilled: the chosen language's, else English, else undefined. */
function messageOf(key: string): string | undefined {
  return (translation as Readonly<Partial<Record<string, string>>>)[key] ?? english[key];
}

/** The text for a key, filled with its values. A key that no loaded catalog has reads as itself. */
export function t(key: MessageKey, params: Params = {}): string {
  const message = messageOf(key);
  return message === undefined ? key : formatMessage(message, params, current.context);
}

/** The value names a key's message uses in the current language: "city" for "Fighting before {city}...". */
export function messageArguments(key: MessageKey): readonly string[] {
  const message = messageOf(key);
  return message === undefined ? [] : argumentNames(message);
}

/** A number in the current language: "1,480"; `{ style: "percent" }` gives "50%". */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return current.numberFormat(options).format(value);
}

/** Names joined as a list in the current language: "A", "A and B", "A, B and C". */
export function formatList(items: readonly string[]): string {
  return current.list.format(items);
}

/** "A", "A or B", "A, B or C", in the current language. */
export function formatEither(items: readonly string[]): string {
  return current.either.format(items);
}

export function currentLocale(): Locale {
  return locale;
}

let translator: typeof t = (key, params) => t(key, params);

/** `t`, as a new function after each change of language, so a component that keeps it sees the change. */
export function currentTranslator(): typeof t {
  return translator;
}

/** Calls `listener` after each change of language; returns the function that stops it. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let request = 0;

/**
 * Switches the language, loading its catalog first. English needs no loading. When calls
 * overlap, the last one wins.
 */
export async function setLocale(next: Locale): Promise<void> {
  // `Locale` grows as languages ship; until then only the loader table knows the others.
  const name: string = next;
  const load = localeLoaders[name];
  // Refused before it takes a ticket, so a bad request never cancels a good one in flight.
  if (name !== "en" && load === undefined) throw new Error(`No catalog for the language "${name}".`);
  const ticket = (request += 1);
  const loaded = load === undefined ? {} : (await load()).default;
  if (ticket !== request) return;
  translation = loaded;
  locale = next;
  current = formatters(tagOf(name));
  translator = (key, params) => t(key, params);
  for (const listener of listeners) listener();
}
