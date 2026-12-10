import type { Scenario } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/manifestScreen";
import { glyphs } from "../../words/glyphs";
import type { ItemNode, Mark } from "./model";
import { takenBy } from "./detail";

/** The Manifest screen's short phrases for an item's mark. Every mark has a word, so none is told by colour or shape alone. */

/** The word for a mark: "Available", "In progress". */
export function markWord(mark: Mark, scenario: Scenario, node?: ItemNode): string {
  return mark === "taken" && node !== undefined
    ? t("manifestScreen.taken", { side: takenBy(scenario, node) })
    : t(`manifestScreen.mark.${mark}`);
}

/** The word with its progress: "In progress, 2 of 3 turns". */
export function stateLine(scenario: Scenario, node: ItemNode): string {
  const word = markWord(node.mark, scenario, node);
  return node.mark === "active" || node.mark === "paused"
    ? `${word} ${glyphs.dot} ${t("manifestScreen.progress", { done: node.progress, turns: node.item.turns })}`
    : word;
}

/** What a screen reader says for an item: "Infiltration tactics, in progress, 2 of 3 turns". */
export function spoken(scenario: Scenario, node: ItemNode): string {
  const name = node.item.name;
  switch (node.mark) {
    case "done":
      return t("manifestScreen.spoken.done", { name });
    case "active":
      return t("manifestScreen.spoken.active", { done: node.progress, name, turns: node.item.turns });
    case "planned":
      return t("manifestScreen.spoken.planned", { name, turn: node.readyTurn });
    case "paused":
      return t("manifestScreen.spoken.paused", { done: node.progress, name, turns: node.item.turns });
    case "open":
      return t("manifestScreen.spoken.open", { name, turns: node.item.turns });
    case "locked":
      return t("manifestScreen.spoken.locked", { name });
    case "closed":
      return t("manifestScreen.spoken.closed", { name });
    case "taken":
      return t("manifestScreen.spoken.taken", { name, side: takenBy(scenario, node) });
  }
}
