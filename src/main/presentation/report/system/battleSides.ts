import type { BattleStoryOutcome } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/battle";
import { factionLabel, type ReportLines, territoryLabel } from "./lines";
import { listNames } from "../../words/names";

/**
 * A battle with several sides, in one sentence: who fought at the place, and who holds it now.
 * The battle card tells it side by side; this is the line the report's list falls back to.
 */
export const battleSidesLines: ReportLines<BattleStoryOutcome> = {
  "battle-story": (outcome, { scenario }) => {
    const place = territoryLabel(scenario, outcome.territoryId);
    const sides = listNames(outcome.sides.map((side) => factionLabel(scenario, side.factionId)));
    const holder = outcome.holder === undefined ? undefined : factionLabel(scenario, outcome.holder.factionId);
    if (holder === undefined) return t("battle.storyEmpty", { place, sides });
    return t(outcome.contested ? "battle.storyContested" : "battle.storyHeld", { holder, place, sides });
  }
};
