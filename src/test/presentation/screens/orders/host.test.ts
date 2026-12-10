// The planning screen's card host: which card shows, and what the first prompt and the guide read of it.
import { describe, expect, it } from "vitest";
import type { GuideStep } from "../../../../main/presentation/orders/turnPrompt";
import { hostModel, hostReducer, initialHost } from "../../../../main/presentation/screens/orders/host";

describe("the card host", () => {
  it("starts on the map, or on the place's card when one is open", () => {
    expect(initialHost(false)).toEqual({ card: "none" });
    expect(initialHost(true)).toEqual({ card: "place" });
  });

  it("opens, toggles and closes cards", () => {
    const orders = hostReducer({ card: "none" }, { card: "orders", kind: "toggled" });
    expect(orders).toEqual({ card: "orders" });
    expect(hostReducer(orders, { card: "orders", kind: "toggled" })).toEqual({ card: "none" });
    expect(hostReducer(orders, { card: "report", kind: "toggled" })).toEqual({ card: "report" });
    expect(hostReducer(orders, { card: "orders", kind: "opened" })).toBe(orders);
    expect(hostReducer(orders, { card: "place", kind: "opened" })).toEqual({ card: "place" });
    expect(hostReducer(orders, { kind: "closed" })).toEqual({ card: "none" });
    const none = { card: "none" } as const;
    expect(hostReducer(none, { kind: "closed" })).toBe(none);
  });

  it("opens the place's card for a refusal when nothing shows, and closes Orders once they are sent", () => {
    expect(hostReducer({ card: "none" }, { kind: "refused", subjectOpen: true })).toEqual({ card: "place" });
    expect(hostReducer({ card: "none" }, { kind: "refused", subjectOpen: false })).toEqual({ card: "none" });
    expect(hostReducer({ card: "report" }, { kind: "refused", subjectOpen: true })).toEqual({ card: "report" });
    expect(hostReducer({ card: "orders" }, { kind: "sent" })).toEqual({ card: "none" });
    expect(hostReducer({ card: "world" }, { kind: "sent" })).toEqual({ card: "world" });
  });
});

describe("the host model", () => {
  const step = { doneWhen: ["any-card-opened"] } as unknown as GuideStep;
  const ordered = { doneWhen: ["order-given"] } as unknown as GuideStep;

  it("hides the first prompt as soon as the player has done what it asks", () => {
    expect(hostModel("none", 0, step)).toEqual({ observed: "none", prompt: step, promptDone: false });
    expect(hostModel("world", 0, step)).toEqual({ observed: "other", prompt: undefined, promptDone: true });
    expect(hostModel("none", 1, ordered).promptDone).toBe(true);
    expect(hostModel("place", 0, undefined)).toEqual({ observed: "place", prompt: undefined, promptDone: false });
  });
});
