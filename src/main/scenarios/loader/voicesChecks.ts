import { chatIntents, claimsOf, toneClaims } from "../../engine/types/chat";
import type { ScenarioDocument } from "../schema/scenarioSchema";
import { idSet, type Issues } from "./issues";

type Table = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

/** The claims a table may name for an intent: the answers of a question, `hedge` and `refuse` for `any`, and the two acknowledgements of tone. */
const claimNames = (intent: string): readonly string[] | undefined =>
  intent === "any"
    ? ["hedge", "refuse"]
    : intent === "talk"
      ? toneClaims
      : (claimsOf as Readonly<Record<string, readonly string[]>>)[intent];

function checkTable(path: string, table: Table, issues: Issues): void {
  for (const [intent, claims] of Object.entries(table)) {
    const known = claimNames(intent);
    if (known === undefined) {
      issues.add(`${path}.${intent}: not an intent of the chat engine`);
      continue;
    }
    for (const claim of Object.keys(claims))
      if (!known.includes(claim)) issues.add(`${path}.${intent}.${claim}: not a claim of that intent`);
  }
}

/** Talk: a voices block needs one voice for every faction, lines for every claim of every question, and tone that cannot sway more than 2. */
export function checkVoices(document: ScenarioDocument, issues: Issues): void {
  const block = document.voices;
  if (block === undefined) return;
  issues.cited("voices", block, idSet(document.sources));
  const factions = idSet(document.factions);
  const voices = new Set(Object.keys(block.voices));
  for (const id of Object.keys(block.assign)) issues.ref("voices.assign", id, factions, "faction");
  for (const faction of document.factions) {
    const voice = block.assign[faction.id];
    if (voice === undefined) issues.add(`voices.assign: missing a voice for "${faction.id}"`);
    else issues.ref(`voices.assign.${faction.id}`, voice, voices, "voice");
  }
  for (const id of Object.keys(block.names)) issues.ref("voices.names", id, factions, "faction");
  for (const faction of document.factions)
    if (block.names[faction.id] === undefined) issues.add(`voices.names: missing a name for "${faction.id}"`);
  if (!(block.bands.hostile < block.bands.wary && block.bands.wary < block.bands.neutral))
    issues.add("voices.bands: hostile, wary and neutral must rise in that order");
  const reach = block.tone.fade.reduce((sum, weight) => sum + weight, 0) * block.tone.perTurn;
  if (reach > 2 + 1e-9)
    issues.add(`voices.tone: a speaker could sway ${String(reach)}, more than the 2 the treaty score allows`);
  if (block.tone.step > block.tone.perTurn) issues.add("voices.tone.step: larger than the points one turn may hold");
  if (block.limits.groupMin > block.limits.groupMax) issues.add("voices.limits: groupMin is above groupMax");
  if (block.limits.groupMax > document.factions.length)
    issues.add("voices.limits.groupMax: more than the scenario has factions");

  for (const intent of chatIntents)
    if (block.understand.keywords[intent] === undefined)
      issues.add(`voices.understand.keywords: missing the intent "${intent}"`);
  for (const intent of Object.keys(block.understand.keywords))
    if (!(chatIntents as readonly string[]).includes(intent))
      issues.add(`voices.understand.keywords.${intent}: not an intent of the chat engine`);
  checkTable("voices.lines", block.lines, issues);
  for (const [id, voice] of Object.entries(block.voices))
    if (voice.lines !== undefined) checkTable(`voices.voices.${id}.lines`, voice.lines, issues);
  // Every claim of every question has at least three variants, from its own lines or the fallback.
  for (const intent of chatIntents) {
    for (const claim of claimsOf[intent]) {
      const own = block.lines[intent]?.[claim] ?? block.lines["any"]?.[claim];
      if (own === undefined || own.length < 3)
        issues.add(`voices.lines.${intent}.${claim}: needs at least three variants`);
    }
  }
  for (const claim of toneClaims)
    if ((block.lines["talk"]?.[claim]?.length ?? 0) < 1) issues.add(`voices.lines.talk.${claim}: needs a line`);
}
