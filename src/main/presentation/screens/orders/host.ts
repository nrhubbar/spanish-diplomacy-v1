import { type GuideDone, type GuideStep, stepDone } from "../../orders/turnPrompt";

/**
 * The planning screen's card host: which card shows over the map, and what follows from it. The
 * screen keeps a `HostState` with `hostReducer` and reads everything else from `hostModel`; nothing
 * is decided while rendering.
 */

/** The map alone, a place's card, the Orders list, Production, the Report, or a top bar card (the turn's, World). Menu has its own dialog. */
export type HostCard = "none" | "place" | "orders" | "production" | "report" | "turn" | "world";
/** The cards a bar button opens, and closes when it shows. */
export type BarCard = Exclude<HostCard, "none" | "place">;

export interface HostState {
  readonly card: HostCard;
}

export type HostEvent =
  /** A tap on the map, a row of a list, a deep link: this card opens. */
  | { readonly card: HostCard; readonly kind: "opened" }
  /** A bar's button: its card opens, or closes when it shows. */
  | { readonly card: BarCard; readonly kind: "toggled" }
  | { readonly kind: "closed" }
  /** The host refused an order. With no card open, the place's card opens to say why. */
  | { readonly kind: "refused"; readonly subjectOpen: boolean }
  /** Online, this side's orders were sent: the Orders list closes and the map shows. */
  | { readonly kind: "sent" };

/** The map alone at rest; the place's card when one is open (coming back to a turn being planned). */
export const initialHost = (subjectOpen: boolean): HostState => ({ card: subjectOpen ? "place" : "none" });

export function hostReducer(state: HostState, event: HostEvent): HostState {
  switch (event.kind) {
    case "opened":
      return event.card === state.card ? state : { card: event.card };
    case "toggled":
      return { card: state.card === event.card ? "none" : event.card };
    case "closed":
      return state.card === "none" ? state : { card: "none" };
    case "refused":
      return state.card === "none" && event.subjectOpen ? { card: "place" } : state;
    case "sent":
      return state.card === "orders" ? { card: "none" } : state;
  }
}

/** How the guided turn names the card that shows. */
export type ObservedCard = "none" | "place" | "orders" | "report" | "other";

export interface HostModel {
  /** What the guided first turn and the tutorial read of the card. */
  readonly observed: ObservedCard;
  /** The first prompt was answered by what the player did: put it away. */
  readonly promptDone: boolean;
  /** The first prompt to show, if any. */
  readonly prompt: GuideStep | undefined;
}

/**
 * What follows from the card shown and the plan: the first prompt (gone as soon as the player has
 * done what it asks), and the card as the guide reads it.
 */
export function hostModel(card: HostCard, ordersGiven: number, step: GuideStep | undefined): HostModel {
  const happened = new Set<GuideDone>();
  if (card !== "none") {
    happened.add("target-opened");
    happened.add("any-card-opened");
  }
  if (ordersGiven > 0) happened.add("order-given");
  const promptDone = step !== undefined && stepDone(step, happened);
  return {
    observed: card === "place" || card === "orders" || card === "none" || card === "report" ? card : "other",
    prompt: promptDone ? undefined : step,
    promptDone
  };
}
