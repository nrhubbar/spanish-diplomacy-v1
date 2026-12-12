import { conditionMet } from "../../../engine/manifest/conditions";
import { placeNeeds } from "../../../engine/manifest/effects";
import { conditionsOf, manifestRefusal } from "../../../engine/manifest/status";
import type { FactionId, GameState, ManifestOrder, ManifestRefusal, Resources, Scenario } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/manifestScreen";
import { amountText } from "../../economy/amounts";
import { conditionText, effectsText, itemName, manifestRefusalText } from "../../manifest/items";
import { requireFaction } from "../../../engine/lookup";
import type { ItemNode, ManifestModel } from "./model";
import { priceNow } from "./model";

/** What the detail panel says about one item, in words. */

export interface Need {
  readonly met: boolean;
  readonly text: string;
}

/** One way to start the item: the slot, the item it pauses, and why the engine would refuse it. */
export interface Choice {
  readonly pauses?: string;
  readonly refusal?: string;
  readonly slot: number;
}

export type Action =
  /** Nothing to do here: done, in progress, or the screen is only being read. */
  | { readonly kind: "none"; readonly note?: string }
  /** Ordered this turn: it can be taken back. */
  | { readonly kind: "planned"; readonly slot: number }
  /** It cannot be started, and this is why. */
  | { readonly kind: "blocked"; readonly reason: string }
  /** It can be started in these slots (one when a slot is free); some may be refused. */
  | { readonly choices: readonly Choice[]; readonly kind: "start"; readonly resume: boolean };

export interface Detail {
  readonly action: Action;
  readonly closes: readonly string[];
  readonly description: string;
  readonly gives: readonly string[];
  readonly name: string;
  readonly needs: readonly Need[];
  readonly notes: readonly string[];
  readonly opens: readonly string[];
  /** What starting costs now, as words; empty when it is paid already. */
  readonly price: string;
  readonly priceFree: boolean;
  readonly turns: number;
}

/** A refusal in words: the engine's own. */
export const refusalWords = manifestRefusalText;

const orderFor = (factionId: FactionId, node: ItemNode, slot: number): ManifestOrder => ({
  factionId,
  itemId: node.id,
  kind: "manifest",
  slot
});

/** What the detail of one item is worked out from. */
export interface DetailInput {
  /** False when the player is only reading (no turn being planned). */
  readonly act: boolean;
  readonly factionId: FactionId;
  /** Why the engine would refuse this order beside the rest of the player's plan, or undefined when it would stand. */
  readonly judge: (order: ManifestOrder) => ManifestRefusal | undefined;
  readonly model: ManifestModel;
  readonly node: ItemNode;
  readonly scenario: Scenario;
  readonly state: GameState;
}

/** How the item can be started now, or why it cannot. */
function actionOf({ act, factionId, judge, model, node, scenario, state }: DetailInput): Action {
  if (node.mark === "done") return { kind: "none", note: t("manifestScreen.doneNote") };
  if (node.mark === "planned" && node.slot !== undefined)
    return act ? { kind: "planned", slot: node.slot } : { kind: "none" };
  if (node.mark === "paused" && node.status.state === "active")
    return { kind: "none", note: t("manifestScreen.pausedByOrder") };
  if (node.mark === "active")
    return {
      kind: "none",
      note: t("manifestScreen.working", { done: node.progress, number: (node.slot ?? 0) + 1, turns: node.item.turns })
    };
  if (node.status.state !== "open" && node.status.state !== "paused" && node.mark !== "paused") {
    const refusal = manifestRefusal(scenario, state, orderFor(factionId, node, 0));
    return { kind: "blocked", reason: refusal === undefined ? "" : manifestRefusalText(scenario, refusal, factionId) };
  }
  if (!act) return { kind: "none", note: t("manifestScreen.readOnly") };
  const free = model.slots.filter((slot) => slot.itemId === undefined);
  const wanted = free.length > 0 ? free.slice(0, 1) : model.slots;
  const choices = wanted.map((slot): Choice => {
    const refusal = judge(orderFor(factionId, node, slot.slot));
    return {
      ...(slot.itemId === undefined ? {} : { pauses: itemName(scenario, slot.itemId) }),
      ...(refusal === undefined ? {} : { refusal: refusalWords(scenario, refusal, factionId) }),
      slot: slot.slot
    };
  });
  return { choices, kind: "start", resume: node.mark === "paused" };
}

/** Everything the panel shows for an item. */
export function detailOf(input: DetailInput): Detail {
  const { factionId, node, scenario, state } = input;
  const { item } = node;
  const missing = [...conditionsOf(item), ...placeNeeds(scenario, state, factionId, item)];
  const price: Resources = priceNow(state, factionId, node);
  const paid = node.status.state === "paused" || node.mark === "paused";
  const notes = [
    ...(item.setback ? [t("manifestScreen.setback", { faction: requireFaction(scenario, factionId).name })] : []),
    ...(item.kind === "contested" ? [t("manifestScreen.contested")] : []),
    ...(item.kind === "repeatable" ? [t("manifestScreen.repeatable")] : [])
  ];
  return {
    action: actionOf(input),
    closes: node.closes.map((id) => itemName(scenario, id)),
    description: item.description,
    gives: effectsText(scenario, item.effects),
    name: item.name,
    needs: missing.map((condition) => ({
      met: conditionMet(scenario, state, factionId, condition),
      text: conditionText(scenario, condition, factionId)
    })),
    notes,
    opens: node.opens.map((id) => itemName(scenario, id)),
    price: paid ? "" : amountText(scenario, price, ", "),
    priceFree: paid,
    turns: item.turns
  };
}

/** The name of the side that took an item, for the mark's word. */
export function takenBy(scenario: Scenario, node: ItemNode): string {
  return node.takenBy === undefined ? "" : requireFaction(scenario, node.takenBy).name;
}
