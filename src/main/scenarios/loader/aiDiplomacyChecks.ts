import type { ScenarioDocument } from "../schema/scenarioSchema";
import { idSet, type Issues } from "./issues";

/** Diplomacy: `ai.diplomacy` needs the scenario's `diplomacy` block, one motive set per faction, and only ids the scenario has. */
export function checkAiDiplomacy(document: ScenarioDocument, issues: Issues): void {
  const block = document.ai.diplomacy;
  if (block === undefined) return;
  issues.cited("ai.diplomacy", block, idSet(document.sources));
  const factions = idSet(document.factions);
  const territories = idSet(document.territories);
  for (const id of Object.keys(block.factions)) issues.ref("ai.diplomacy.factions", id, factions, "faction");
  for (const faction of document.factions) {
    const motives = block.factions[faction.id];
    if (motives === undefined) {
      issues.add(`ai.diplomacy.factions: missing motives for "${faction.id}"`);
      continue;
    }
    const path = `ai.diplomacy.factions.${faction.id}`;
    motives.wants.forEach((want) => {
      issues.ref(`${path}.wants`, want.territory, territories, "territory");
    });
    motives.fears.forEach((fear) => {
      issues.ref(`${path}.fears`, fear.faction, factions, "faction");
      if (fear.faction === faction.id) issues.add(`${path}.fears: a faction cannot fear itself`);
    });
    if (motives.patron !== undefined) {
      issues.ref(`${path}.patron`, motives.patron, factions, "faction");
      if (motives.patron === faction.id) issues.add(`${path}.patron: a faction cannot be its own patron`);
    }
    if (/[a-z0-9]+-[a-z0-9]+/u.test(motives.outlook) && factions.has(motives.outlook.trim()))
      issues.add(`${path}.outlook: shows an id`);
  }
  if (block.leader.margin >= block.leader.full)
    issues.add("ai.diplomacy.leader: the brake must begin (margin) before it is at full strength (full)");
}
