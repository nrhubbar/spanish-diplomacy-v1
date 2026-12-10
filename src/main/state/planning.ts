/**
 * The planning screen's state transitions, split by concern: the draft (`planning/draft.ts`),
 * the cursor's proposals (`planning/proposal.ts`, with what they offer in `offers.ts`, what they order in `proposalOrders.ts` and Give the order in `give.ts`), and the plan's own kinds of order. Import from here.
 */
export * from "./planning/air";
export * from "./planning/blocks";
export * from "./planning/builds";
export * from "./planning/cursor";
export * from "./planning/disband";
export * from "./planning/draft";
export * from "./planning/manifest";
export * from "./planning/manifestRefusal";
export * from "./planning/orders";
export * from "./planning/placeCardView";
export * from "./planning/plan";
export * from "./planning/give";
export * from "./planning/memo";
export * from "./planning/offers";
export * from "./planning/proposal";
export * from "./planning/proposalOrders";
export * from "./planning/ticks";
export * from "./planning/recruitment";
export * from "./planning/submitted";
