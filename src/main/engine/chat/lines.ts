import type { ChatBand, LineIntent, VoicesRules } from "../types";

/**
 * Stock lines. A spoken line is three parts, chosen by one number (a message's `variant`):
 *   core: the voice's own lines for the claim, else the common ones for the claim, else the voice's
 *         and the common fallback for a hedge or a refusal (`any`);
 *   lead: what the voice says first, by the trust band;
 *   tail: what the voice may add last, or nothing.
 * The count of variants is cores * leads * (tails + 1). A line is kept to about twenty words: if a
 * lead and a tail would take it past `maxWords` (a side's name counted as two words), the tail is
 * left off, then the lead. This file only picks the text with its slots in; filling the slots with
 * names and numbers is `presentation/chat.ts`.
 */

/** The most words a line may run to before its lead and tail give way. */
export const maxWords = 20;

/** Words in a template, with a side's name counted as two. */
export const wordsIn = (template: string): number =>
  template.split(/\s+/u).filter((word) => word !== "").length + (template.match(/\{side\}/gu)?.length ?? 0);

/** The voice a faction speaks with, or none (the empty name, which has only the common lines). */
export const voiceOf = (rules: VoicesRules, side: string): string =>
  (rules.assign as Readonly<Record<string, string | undefined>>)[side] ?? "";

/** How a computer stands toward a person, by its trust in them. */
export function bandOf(rules: VoicesRules, trust: number): ChatBand {
  return trust < rules.bands.hostile
    ? "hostile"
    : trust < rules.bands.wary
      ? "wary"
      : trust < rules.bands.neutral
        ? "neutral"
        : "warm";
}

export function coresOf(rules: VoicesRules, voiceId: string, intent: LineIntent, claim: string): readonly string[] {
  const voice = rules.voices[voiceId];
  return (
    voice?.lines?.[intent]?.[claim] ??
    rules.lines[intent]?.[claim] ??
    voice?.lines?.["any"]?.[claim] ??
    rules.lines["any"]?.[claim] ??
    []
  );
}

/** A claim that announces an attack or a broken word is never said in the warm band's leads ("Gladly: I will break my word"): it takes the neutral band's. */
const grave = (intent: LineIntent, claim: string): boolean =>
  (intent === "attack" && claim === "yes") ||
  (intent === "keep" && claim === "no") ||
  (intent === "join" && claim === "yes");

function partsOf(
  rules: VoicesRules,
  voiceId: string,
  intent: LineIntent,
  claim: string,
  spoken: ChatBand,
  atTheTable: boolean
): { readonly cores: readonly string[]; readonly leads: readonly string[]; readonly tails: readonly string[] } {
  const voice = rules.voices[voiceId];
  const band = spoken === "warm" && grave(intent, claim) ? "neutral" : spoken;
  return {
    cores: coresOf(rules, voiceId, intent, claim),
    leads: (atTheTable ? voice?.tableLeads?.[band] : undefined) ?? voice?.leads[band] ?? [""],
    tails: voice?.tails ?? []
  };
}

/** How many different lines a voice has for a claim in a band. */
export function lineCount(
  rules: VoicesRules,
  voiceId: string,
  intent: LineIntent,
  claim: string,
  band: ChatBand,
  atTheTable = false
): number {
  const { cores, leads, tails } = partsOf(rules, voiceId, intent, claim, band, atTheTable);
  return Math.max(1, cores.length * Math.max(1, leads.length) * (tails.length + 1));
}

/** The line a variant number picks, with its slots still in it; empty if the voice has no line for the claim. */
export function templateOf(
  rules: VoicesRules,
  voiceId: string,
  intent: LineIntent,
  claim: string,
  band: ChatBand,
  variant: number,
  atTheTable = false
): string {
  const { cores, leads, tails } = partsOf(rules, voiceId, intent, claim, band, atTheTable);
  const core = cores[variant % Math.max(1, cores.length)];
  if (core === undefined) return "";
  const lead = leads[Math.floor(variant / cores.length) % Math.max(1, leads.length)] ?? "";
  const tail = tails[(Math.floor(variant / (cores.length * Math.max(1, leads.length))) % (tails.length + 1)) - 1] ?? "";
  const whole = [lead, core, tail].filter((part) => part !== "").join(" ");
  if (wordsIn(whole) <= maxWords) return whole;
  const shorter = [lead, core].filter((part) => part !== "").join(" ");
  return wordsIn(shorter) <= maxWords ? shorter : core;
}
