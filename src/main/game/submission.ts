import { abandonDraft, amendDraft, createDraft, markDraft } from "../engine/diplomacy/drafts";
import { setIntent } from "../engine/diplomacy/intents";
import { requestCase } from "../engine/diplomacy/consent";
import { applyBuildOrder } from "../engine/economy/catalogue";
import { recruitSlots } from "../engine/recruitment/sites";
import { canAfford, subtractResources } from "../engine/resources";
import { entryOf, itemOf } from "../engine/manifest/items";
import { slotCount } from "../engine/manifest/slots";
import { manifestRefusal, priceToStart } from "../engine/manifest/status";
import { recruitPrice } from "../engine/manifest/effects";
import type {
  BuildOrder,
  ChatRefusal,
  DiplomacyRefusal,
  ManifestOrder,
  FactionId,
  GameState,
  Order,
  RecruitOrder,
  Resources,
  Scenario,
  UnitId,
  ValidationResult
} from "../engine/types";
import { validateSubmission } from "../engine/validation";
import type { PlayerCommand } from "./types";

/** A seat may hold this many Recruit and Build orders for each place it holds, at most; no real turn comes near it. */
export const ordersPerPlace = 4;

/**
 * What the service saves for a seat, judged against the board being planned on: every order on its
 * own (the engine's gateway), then the whole set, so nothing is saved that resolution would
 * refuse for certain and then keep in the record. All of it is the engine's own rules:
 * - a unit order per unit at most (so no more unit orders than the seat has units);
 * - Recruit and Build orders in a small multiple of the places the seat holds;
 * - Builds queued one after another against the treasury, as the turn's first step does, so a
 *   duplicate, a contradicting level or a cost the treasury cannot cover is refused;
 * - Recruits within each territory's slots and what is left of the treasury.
 */
export function checkOrders(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  orders: readonly Order[]
): ValidationResult {
  const alone = validateSubmission(scenario, state, factionId, { factionId, orders });
  if (!alone.ok) return alone;
  const own = Object.values(state.units).filter((unit) => unit.factionId === factionId).length;
  const placed = orders.filter((order) => order.kind === "recruit" || order.kind === "build").length;
  const manifests = orders.filter((order): order is ManifestOrder => order.kind === "manifest");
  if (manifests.length > slotCount(scenario, state, factionId))
    return { ok: false, refusal: { code: "manifest-no-such-slot", slots: slotCount(scenario, state, factionId) } };
  if (orders.length - placed - manifests.length > own || placed > ordersPerPlace * placesHeld(state, factionId))
    return { ok: false, refusal: { code: "order-unavailable" } };

  const builds = orders.filter((order): order is BuildOrder => order.kind === "build");
  let board = state;
  for (const order of builds) {
    const applied = applyBuildOrder(scenario, board, order);
    if (!applied.ok) return { ok: false, refusal: applied.refusal };
    board = applied.state;
  }
  let balance: Resources = board.treasuries[factionId] ?? {};
  const used = new Map<string, number>();
  for (const order of orders.filter((entry): entry is RecruitOrder => entry.kind === "recruit")) {
    const count = used.get(order.territoryId) ?? 0;
    const slots = recruitSlots(scenario, state, order.territoryId);
    if (count >= slots) return { ok: false, refusal: { code: "recruit-slots-full", slots } };
    const cost = recruitPrice(scenario, state, factionId, order.unitTypeId);
    if (!canAfford(balance, cost)) return { ok: false, refusal: { code: "payment-short-at-reveal" } };
    balance = subtractResources(balance, cost);
    used.set(order.territoryId, count + 1);
  }
  // Manifest orders pay after Build and Recruit orders, as reveal does; the items already running are the board's.
  let manifest = state.manifest;
  for (const order of manifests) {
    const refusal = manifestRefusal(
      scenario,
      {
        ...state,
        ...(manifest === undefined ? {} : { manifest }),
        treasuries: { ...state.treasuries, [factionId]: balance }
      },
      order
    );
    if (refusal !== undefined) return { ok: false, refusal };
    const item = itemOf(scenario, order.itemId);
    if (item === undefined || manifest === undefined) continue;
    const entry = entryOf({ manifest }, factionId);
    balance = subtractResources(balance, priceToStart(state, factionId, item));
    manifest = {
      ...manifest,
      factions: {
        ...manifest.factions,
        [factionId]: {
          ...entry,
          progress: { ...entry.progress, [item.id]: entry.progress[item.id] ?? 0 },
          slots: entry.slots.map((held, slot) => (slot === order.slot ? item.id : held))
        }
      }
    };
  }
  return { ok: true };
}

/** Territories and sub-territories the faction holds, or controls with others. */
function placesHeld(state: GameState, factionId: FactionId): number {
  const territories = Object.values(state.control).filter((control) =>
    control.kind === "controlled" ? control.factionId === factionId : control.factionIds.includes(factionId)
  ).length;
  const sites = Object.values(state.subTerritories).filter((site) => site.holder === factionId).length;
  return territories + sites;
}

/** The treaty commands. The sender is the faction the host has matched to the player. */
export type TreatyCommand = Extract<
  PlayerCommand,
  { readonly kind: "abandon-treaty" | "draft-treaty" | "end-agreement" | "mark-treaty" | "war-case" }
>;

/**
 * Judges a treaty command against the board being planned on, for its sender alone: a draft must
 * name the sender among its parties, and may give away only what the sender could (a clause for
 * another side's money or items is a request, checked by that side at reveal); a mark or an
 * abandonment is only for a draft the sender is a party to (a draft the sender is not party to
 * reads as not there); amending is refused once another party has ended its turn (`committed`).
 * An ultimatum's attached orders may not use a unit in `ordered`, the units the sender's saved orders already use.
 * Returns the next board, or the refusal.
 */
export function checkTreatyCommand(
  scenario: Scenario,
  state: GameState,
  command: TreatyCommand,
  committed: ReadonlySet<FactionId>,
  ordered: ReadonlySet<UnitId> = new Set()
): { readonly ok: true; readonly state: GameState } | { readonly ok: false; readonly refusal: DiplomacyRefusal } {
  const result = (() => {
    switch (command.kind) {
      case "draft-treaty":
        return command.draftId === undefined
          ? createDraft(scenario, state, command.factionId, command.body, ordered, committed)
          : amendDraft(
              scenario,
              state,
              command.factionId,
              command.draftId,
              command.body,
              committed,
              command.revision ?? -1,
              ordered
            );
      case "mark-treaty":
        return markDraft(state, command.factionId, command.draftId, command.mark, command.revision);
      case "abandon-treaty":
        return abandonDraft(state, command.factionId, command.draftId);
      case "end-agreement":
        return setIntent(state, command.factionId, command.agreementId, command.how, command.undo === true);
      case "war-case":
        return requestCase(
          scenario,
          state,
          command.factionId,
          command.against,
          command.drop === true,
          command.undo === true
        );
    }
  })();
  return result.ok ? { ok: true, state: result.state } : result;
}

/** The talk commands. The sender is the faction the host has matched to the player. */
export type ChatCommand = Extract<
  PlayerCommand,
  { readonly kind: "chat-ask" | "chat-mute" | "chat-open-group" | "chat-report" | "chat-say" }
>;

/**
 * What a talk command must be before the board's chat is asked: the scenario has chat; every side
 * it names is in the game; a question names the computer it is put to (or a pair channel has just
 * the one) and a subject where the question is about a third side; a mute is of another person, and
 * only a person (`people` holds the factions people play). Membership, size and rate are the chat
 * rules' (`engine/chat/rules.ts`), which hold the state they count in. Returns the refusal, or nothing.
 */
export function checkChatCommand(
  scenario: Scenario,
  command: ChatCommand,
  people: ReadonlySet<FactionId>
): ChatRefusal | undefined {
  if (scenario.voices === undefined) return { code: "chat-unavailable" };
  const known = (id: FactionId | undefined): boolean => id === undefined || scenario.index.factions.has(id);
  switch (command.kind) {
    case "chat-say":
      return known(command.to) ? undefined : { code: "unknown-side" };
    case "chat-ask": {
      if (!known(command.subject) || !known(command.to)) return { code: "unknown-side" };
      if (command.to !== undefined && (command.to === command.factionId || command.subject === command.to))
        return { code: "nobody-to-ask" };
      return command.intent === "join" && command.subject === undefined ? { code: "unknown-side" } : undefined;
    }
    case "chat-open-group":
      return command.members.every((id) => known(id)) ? undefined : { code: "unknown-side" };
    case "chat-mute":
      return known(command.target) && people.has(command.target) && command.target !== command.factionId
        ? undefined
        : { code: "not-a-person" };
    case "chat-report":
      return undefined;
  }
}
