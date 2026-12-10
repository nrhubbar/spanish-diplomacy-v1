import type { ChatIntent, FactionId, Scenario, VoicesRules } from "../../engine/types";

/**
 * Understanding a free text message: only as far as a small table of keywords allows, and no
 * further. The table is the scenario's (`voices.understand`). A message is a question only if the
 * table matches it for one intent with at least the scenario's confidence and clearly better than
 * any other; otherwise it is tone alone, which can sway a little and is answered with at most a
 * short acknowledgement. The text is never kept by this module, never logged, and never put in an error.
 */

export type Tone = "friendly" | "hostile" | "neutral";

export interface Understood {
  /** How sure the table is of `intent`, 0 to 1. */
  readonly confidence: number;
  /** Set only when the match reached the scenario's confidence and was clear. */
  readonly intent?: ChatIntent;
  /** A side the text names, other than the speaker's own and the computer's. */
  readonly subject?: FactionId;
  readonly tone: Tone;
}

/** A strong phrase is enough to be a question on its own; weak words must add up. */
const strongHit = 0.9;
const weakHit = 0.4;
const weakCap = 0.8;
/** How much better than the next intent the best must be. */
const clearBy = 0.2;

/** Lower case, with every run of anything but letters and digits as one space, and a space at each end so a whole word or phrase can be found. */
const normalise = (text: string): string =>
  ` ${text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** The tone of a text: kind words against harsh ones; a negation just before a kind word (or one word before) in the same clause turns it, so "No, thank you" is still kind. */
export function toneOf(table: VoicesRules["understand"], text: string): Tone {
  const friendly = new Set(table.friendly);
  const hostile = new Set(table.hostile);
  const negations = new Set(table.negations);
  let score = 0;
  for (const clause of text.split(/[.,;:!?\n]+/u)) {
    const words = normalise(clause).trim().split(" ");
    words.forEach((word, place) => {
      const negated = negations.has(words[place - 1] ?? "") || negations.has(words[place - 2] ?? "");
      if (friendly.has(word)) score += negated ? -1 : 1;
      else if (hostile.has(word)) score -= 1;
    });
  }
  return score > 0 ? "friendly" : score < 0 ? "hostile" : "neutral";
}

/** Reads a free text message to a computer player `self`, spoken by `speaker`. */
export function understandText(
  scenario: Scenario,
  rules: Pick<VoicesRules, "keywordConfidence" | "understand">,
  text: string,
  self: FactionId,
  speaker: FactionId
): Understood {
  const padded = normalise(text);
  const scores = (
    Object.entries(rules.understand.keywords) as [
      ChatIntent,
      { readonly strong: readonly string[]; readonly weak: readonly string[] }
    ][]
  ).map(([intent, table]): [ChatIntent, number] => {
    if (table.strong.some((phrase) => padded.includes(` ${phrase} `))) return [intent, strongHit];
    const weak = table.weak.filter((word) => padded.includes(` ${word} `)).length;
    return [intent, Math.min(weakCap, weak * weakHit)];
  });
  const ranked = [...scores].sort((a, b) => b[1] - a[1]);
  const [best, next] = ranked as [[ChatIntent, number], [ChatIntent, number]];
  const clear = best[1] >= rules.keywordConfidence && best[1] - next[1] >= clearBy;
  // The side named first in the text, by its name or by the plain form of its id ("united kingdom"), never the computer's own or the speaker's.
  let subject: FactionId | undefined;
  let earliest = Number.POSITIVE_INFINITY;
  for (const faction of scenario.factions) {
    if (faction.id === self || faction.id === speaker) continue;
    for (const name of [faction.name, faction.id]) {
      const at = padded.indexOf(` ${normalise(name).trim()} `);
      if (at >= 0 && at < earliest) {
        earliest = at;
        subject = faction.id;
      }
    }
  }
  // A question about an attack or a war needs a side it can recognise, or "me" and "us": a name it does not know is not read as the asker.
  const aboutSomeone =
    subject !== undefined ||
    padded
      .trim()
      .split(" ")
      .some((word) => rules.understand.self.includes(word));
  const certain = clear && (aboutSomeone || (best[0] !== "attack" && best[0] !== "join"));
  return {
    confidence: best[1],
    ...(certain ? { intent: best[0] } : {}),
    ...(subject === undefined ? {} : { subject }),
    tone: toneOf(rules.understand, text)
  };
}
