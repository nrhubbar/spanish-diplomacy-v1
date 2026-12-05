// The guide's small pieces: its memory, its store slice, the Start screen's offer, and where it finds controls on screen.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../main/app";
import { RegistryContext } from "../../main/hooks";
import { exitGame } from "../../main/state/gameSlice";
import { begin } from "../../main/tutorial/machine";
import { remember, remembered } from "../../main/tutorial/memory";
import { guideHolds, guideLive, tutorialSet, tutorialWanted } from "../../main/tutorial/slice";
import { bringIntoCard, findTarget } from "../../main/tutorial/targets";
import { shippedRegistry, testStore } from "../support";

afterEach(() => { cleanup(); window.localStorage.clear(); document.body.innerHTML = ""; });

describe("memory", () => {
  it("remembers how the guide ended, forgets it, and reads a blocked store as nothing", () => {
    expect(remembered(window.localStorage)).toBeUndefined();
    remember(window.localStorage, "finished");
    expect(remembered(window.localStorage)).toBe("finished");
    window.localStorage.setItem("hegemony.tutorial", "junk");
    expect(remembered(window.localStorage)).toBeUndefined();
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(remembered(broken)).toBeUndefined();
    expect(() => { remember(broken, "skipped"); }).not.toThrow();
    expect(remembered(undefined)).toBeUndefined();
  });
});

describe("the slice", () => {
  const store = () => testStore({}, shippedRegistry());

  it("holds the guide for its game, lives while running, and clears on leaving", () => {
    const s = store();
    expect(guideLive(s.getState())).toBe(false);
    s.dispatch(tutorialWanted());
    expect(guideHolds(s.getState(), "local-1")).toBe(true);
    s.dispatch(tutorialSet({ run: begin("local-1", 1), wanted: false }));
    expect(s.getState().tutorial.wanted).toBe(false);
    expect(guideHolds(s.getState(), "local-1")).toBe(true);
    expect(guideHolds(s.getState(), "local-2")).toBe(false);
    expect(guideLive(s.getState())).toBe(true);
    s.dispatch(tutorialSet({ run: { ...begin("local-1", 1), ended: "skipped" }, wanted: false }));
    expect(guideLive(s.getState())).toBe(false);
    expect(guideHolds(s.getState(), "local-1")).toBe(true);
    s.dispatch(exitGame());
    expect(s.getState().tutorial).toEqual({ wanted: false });
  });
});

describe("the Start screen", () => {
  function start() {
    const registry = shippedRegistry();
    const store = testStore({}, registry);
    render(
      <Provider store={store}><RegistryContext value={registry}><MemoryRouter><App /></MemoryRouter></RegistryContext></Provider>
    );
    return store;
  }

  it("offers Show me how first, until the device remembers the guide", async () => {
    start();
    const names = (await screen.findAllByRole("button")).map((button) => button.textContent);
    expect(names.slice(0, 2)).toEqual(["Show me how", "Create game"]);
    cleanup();
    remember(window.localStorage, "skipped");
    start();
    await screen.findByRole("button", { name: "Create game" });
    expect(screen.queryByRole("button", { name: "Show me how" })).toBeNull();
  });

  it("starts a Spain game with the guide asked for", async () => {
    const store = start();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Show me how" }));
    expect(store.getState().tutorial.wanted).toBe(true);
    expect(store.getState().game.session.phase).not.toBe("idle");
  });
});

describe("finding controls", () => {
  const page = (html: string): HTMLElement => {
    const root = document.createElement("div");
    root.innerHTML = html;
    document.body.append(root);
    return root;
  };

  it("finds each control by the screen's own markup, the first of two states that is there", () => {
    const root = page(`
      <aside class="card-host">
        <details data-section="units"><summary id="units">Units</summary><button class="tick-all" id="all"></button></details>
        <button class="action-row" data-kind="move" id="move"></button>
        <button class="action-row" data-kind="give" id="give"></button>
        <button class="action-row" data-kind="send" id="send"></button>
        <details data-section="recruit" open><summary id="folded">Recruit</summary><ul><li class="buy-type" data-greyed="true"><span class="stepper"><button class="step-button" id="no"></button></span></li><li class="buy-type" data-greyed="false"><span class="stepper"><button class="step-button">-</button><button class="step-button" id="plus">+</button></span></li></ul></details>
        <ul class="pick-list"><li><button><span class="pick-title">Aragón</span></button></li><li><button id="castile"><span class="pick-title">Castilla y León</span></button></li></ul>
      </aside>
      <nav class="bottom-bar"><button data-bar="report" id="report"></button><button class="end-turn-button" id="end"></button></nav>
      <ol class="report-battle-list"><li><details><summary id="battle">x</summary></details></li></ol>`);
    const id = (element: Parameters<typeof findTarget>[0], place?: string) => findTarget(element, place, root)?.id;
    expect(id("tick")).toBe("units");
    root.querySelector("details[data-section=units]")!.setAttribute("open", "");
    expect(id("tick")).toBe("all");
    expect(id("move")).toBe("move");
    expect(id("give")).toBe("give");
    expect(id("send")).toBe("send");
    expect(id("recruit")).toBe("plus");
    root.querySelector("details[data-section=recruit]")!.removeAttribute("open");
    expect(id("recruit")).toBe("folded");
    expect(id("pick", "Castilla y León")).toBe("castile");
    expect(id("pick", "Murcia")).toBeUndefined();
    expect(id("pick")).toBeUndefined();
    expect(id("end-turn")).toBe("end");
    expect(id("report")).toBe("report");
    expect(id("battle")).toBe("battle");
  });

  it("finds the Invade card's control in turn: the force to open, Add, then Give the order", () => {
    const root = page(`<aside class="card-host"><details data-section="invade" open><details data-section="force"><summary id="force">From</summary><button class="action-row" data-kind="add" id="add"></button></details><button class="action-row" data-kind="give" aria-disabled="true" id="give"></button></details></aside>`);
    const id = () => findTarget("invade", undefined, root)?.id;
    expect(id()).toBe("force");
    root.querySelector("details[data-section=force]")!.setAttribute("open", "");
    expect(id()).toBe("add");
    root.querySelector("#give")!.removeAttribute("aria-disabled");
    expect(id()).toBe("give");
  });

  it("prefers the force that comes from the guide's own place", () => {
    const root = page(`<aside class="card-host"><details data-section="invade" open><details data-section="force"><summary id="a"><span class="fold-title">From Cantabria</span></summary></details><details data-section="force"><summary id="m"><span class="fold-title">From Madrid</span></summary><button class="action-row" data-kind="add" id="add"></button></details><button class="action-row" data-kind="give" aria-disabled="true"></button></details></aside>`);
    expect(findTarget("invade", "Madrid", root)?.id).toBe("m");
    root.querySelectorAll("details[data-section=force]")[1]!.setAttribute("open", "");
    expect(findTarget("invade", "Madrid", root)?.id).toBe("add");
    root.querySelectorAll("details[data-section=force]")[1]!.querySelector("button")!.remove();
    expect(findTarget("invade", "Madrid", root)?.tagName).toBe("DETAILS");
    expect(findTarget("invade", "Murcia", root)?.id).toBe("a");
  });

  it("scrolls only the card's own body to bring a control in", () => {
    const root = page(`<div class="card-body"><button id="b"></button></div>`);
    const body = root.querySelector<HTMLElement>(".card-body")!;
    const button = root.querySelector<HTMLElement>("#b")!;
    const box = (top: number, bottom: number) => () => ({ bottom, top }) as DOMRect;
    body.getBoundingClientRect = box(100, 300);
    body.scrollTop = 50;
    button.getBoundingClientRect = box(20, 60);
    bringIntoCard(button);
    expect(body.scrollTop).toBeLessThan(50);
    body.scrollTop = 0;
    button.getBoundingClientRect = box(280, 340);
    bringIntoCard(button);
    expect(body.scrollTop).toBeGreaterThan(0);
    body.scrollTop = 7;
    button.getBoundingClientRect = box(150, 200);
    bringIntoCard(button);
    expect(body.scrollTop).toBe(7);
    bringIntoCard(document.createElement("button"));
  });
});
