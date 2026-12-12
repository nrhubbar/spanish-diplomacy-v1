import { requireSubTerritory } from "../../engine/lookup";
import type { Refusal, Scenario } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/unitBlock";
import { refusalText } from "../words/refusals";
import { territoryName } from "../words/names";

/**
 * A unit that can't join the move being planned is greyed with an
 * icon that says why. The reason is the engine's own refusal (`state/planning/blocks.ts` asks the
 * same movement rules the order is judged by); these functions say which icon a refusal gets and
 * its words. Every code the movement rules can give has a place here; a code with none gets the
 * plain "blocked" icon and its own words.
 */
export type BlockKind =
  "cap" | "fight" | "immobile" | "morale" | "norail" | "other" | "rail" | "reach" | "road" | "sea" | "weather";

/** Every kind, for the stylesheet and tests. */
export const blockKinds: readonly BlockKind[] = [
  "rail",
  "norail",
  "reach",
  "morale",
  "road",
  "fight",
  "sea",
  "weather",
  "immobile",
  "cap",
  "other"
];

/** The icon a refusal gets. */
export function blockKindOf(refusal: Refusal): BlockKind {
  switch (refusal.code) {
    case "rail-full":
      return "rail";
    case "no-rail-line":
    case "no-rail-to-capital":
      return "norail";
    case "out-of-reach":
    case "march-neighbours-only":
    case "motor-too-far":
    case "target-out-of-range":
    case "not-connected":
    case "no-border-from-pocket":
    case "enemy-ground-on-the-way":
      return "reach";
    case "demoralized-attack":
      return "morale";
    case "motor-needs-road":
    case "motor-needs-trucks":
    case "motor-pass-closed":
    case "motor-contested-ground":
    case "foot-only":
      return "road";
    case "cannot-fight-alone":
      return "fight";
    case "port-full":
    case "lane-used":
    case "lane-port-not-held":
    case "hostile-fleet-in-zone":
    case "hostile-fleet-on-the-way":
    case "ship-needs-port":
    case "ships-keep-to-the-sea":
    case "no-sea-lane":
    case "sea-closed":
      return "sea";
    case "grounded-by-weather":
      return "weather";
    case "unit-cannot-move":
      return "immobile";
    case "support-full":
      return "cap";
    default:
      return "other";
  }
}

/** A refusal in words for one unit: the train's capacity names its place; the rest are the engine's refusals. */
export function blockText(scenario: Scenario, refusal: Refusal): string {
  if (refusal.code !== "rail-full") return refusalText(scenario, refusal);
  const territory = territoryName(scenario, requireSubTerritory(scenario, refusal.boarding).territoryId);
  return refusal.left === 0
    ? t("unitBlock.railFull", { territory })
    : t("unitBlock.railShort", { left: refusal.left, territory });
}

/** What a greyed row and its info pane show of a blocked unit: the icon's kind and the reason in words. */
export interface BlockView {
  readonly kind: BlockKind;
  readonly text: string;
}

export function blockView(scenario: Scenario, refusal: Refusal): BlockView {
  return { kind: blockKindOf(refusal), text: blockText(scenario, refusal) };
}
