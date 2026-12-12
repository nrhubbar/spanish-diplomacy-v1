// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FactionId } from "../../main/engine/types";
import { DieChip, DieIcon } from "../../main/components/DieChip";
import { Flag } from "../../main/components/Flag";
import { hoverDelayMs, IconTip, placeNote } from "../../main/components/IconTip";
import { t } from "../../main/i18n";
import "../../main/i18n/en/common";
import "../../main/i18n/en/card";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("shared pieces", () => {
  it("a die chip signs its value, shows +0, and says it is on the die", () => {
    const { container } = render(
      <>
        <DieChip value={-2} />
        <DieChip value={0} />
        <DieChip value={3} />
      </>
    );
    const chips = Array.from(container.querySelectorAll(".die-chip"));
    expect(chips.map((chip) => chip.getAttribute("data-sign"))).toEqual(["minus", "zero", "plus"]);
    expect(chips[1]).toHaveTextContent("+0");
    expect(chips[2]).toHaveTextContent(t("common.dieValue", { value: "+3" }));
  });

  it("the die icon alone is spoken only when named", () => {
    render(<DieIcon label="Roll" />);
    expect(screen.getByRole("img", { name: "Roll" })).toHaveAttribute("data-icon", "die");
  });

  it("an icon tip opens on click, closes on a second click or Escape, one at a time", () => {
    render(
      <>
        <IconTip name="Barricades" note="Takes 2 off the attacker's roll.">
          B
        </IconTip>
        <IconTip name="Attack" note="What these units add.">
          A
        </IconTip>
      </>
    );
    const barricades = screen.getByRole("button", { name: t("common.iconTip", { name: "Barricades" }) });
    const attack = screen.getByRole("button", { name: t("common.iconTip", { name: "Attack" }) });
    fireEvent.click(barricades);
    expect(barricades).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Barricades Takes 2 off the attacker's roll."); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    expect(barricades).toHaveAttribute("aria-describedby", screen.getByRole("tooltip").id);
    fireEvent.click(attack);
    expect(barricades).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    fireEvent.keyDown(attack, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(attack);
    fireEvent.click(attack);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("a tap that focuses the icon opens its note, and a second tap closes it", () => {
    render(
      <IconTip name="Weather" note="Mud takes 3 off.">
        W
      </IconTip>
    );
    const button = screen.getByRole("button");
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.focus(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Mud takes 3 off."); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.click(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("an icon tip shows on focus, hides on blur, and shows after a mouse rests on it", () => {
    vi.useFakeTimers();
    render(
      <IconTip name="Pass" note="Only one counts.">
        P
      </IconTip>
    );
    const button = screen.getByRole("button");
    fireEvent.focus(button);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.blur(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.pointerEnter(button, { pointerType: "touch" });
    act(() => {
      vi.advanceTimersByTime(hoverDelayMs);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    act(() => {
      vi.advanceTimersByTime(hoverDelayMs);
    });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.pointerLeave(button, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.pointerLeave(button, { pointerType: "touch" });
  });

  it("a note is drawn in the body, outside any clipping parent, and in the top layer where the browser has one", () => {
    const shown = vi.fn();
    (HTMLElement.prototype as { showPopover?: () => void }).showPopover = shown;
    render(
      <div style={{ overflow: "hidden" }} data-testid="clip">
        <IconTip name="Men" note="Soldiers.">
          M
        </IconTip>
      </div>
    );
    fireEvent.click(screen.getByRole("button"));
    const note = screen.getByRole("tooltip", { hidden: true });
    expect(note.parentElement).toBe(document.body);
    expect(note).toHaveAttribute("popover", "manual");
    expect(shown).toHaveBeenCalled();
    delete (HTMLElement.prototype as { showPopover?: () => void }).showPopover;
  });

  it("draws a note inside the dialog its icon is in, so a modal dialog leaves it readable", () => {
    render(
      <dialog open>
        <IconTip name="Men" note="Soldiers.">
          M
        </IconTip>
      </dialog>
    );
    fireEvent.click(screen.getByRole("button", { hidden: true }));
    expect(screen.getByRole("tooltip", { hidden: true }).parentElement?.tagName).toBe("DIALOG");
  });

  it("Escape anywhere and a tap elsewhere close an open note; a tap on its own icon does not", () => {
    render(
      <>
        <IconTip label="Out of room" name="Rail is full">
          T
        </IconTip>
        <p>Elsewhere</p>
      </>
    );
    const button = screen.getByRole("button", { name: t("card.menOf", { full: "room", men: "Out" }) });
    fireEvent.click(button);
    expect(screen.getByRole("tooltip")).toHaveTextContent(t("card.roll.trait", { general: "Rail", trait: "full" }));
    expect(screen.getByRole("tooltip")).not.toHaveTextContent(
      "Rail is full " // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    );
    fireEvent.keyDown(document, { key: "Tab" });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.pointerDown(button);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("a note is placed under its icon, flipped above at the bottom, and kept inside the screen", () => {
    const view = { height: 600, width: 390 };
    const note = { height: 40, width: 200 };
    expect(placeNote({ bottom: 100, left: 100, right: 124, top: 76 }, note, view)).toEqual({ left: 12, top: 106 });
    expect(placeNote({ bottom: 100, left: 0, right: 24, top: 76 }, note, view)).toEqual({ left: 8, top: 106 });
    expect(placeNote({ bottom: 100, left: 366, right: 390, top: 76 }, note, view)).toEqual({ left: 182, top: 106 });
    expect(placeNote({ bottom: 590, left: 100, right: 124, top: 566 }, note, view)).toEqual({ left: 12, top: 520 });
    expect(placeNote({ bottom: 30, left: 100, right: 124, top: 6 }, { height: 580, width: 200 }, view)).toEqual({
      left: 12,
      top: 36
    });
  });

  it("Escape closes an open note and goes no further, however the note was opened", () => {
    vi.useFakeTimers();
    const heard = vi.fn();
    window.addEventListener("keydown", heard);
    render(
      <IconTip name="Pass" note="Only one counts.">
        P
      </IconTip>
    );
    const button = screen.getByRole("button");
    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    act(() => {
      vi.advanceTimersByTime(hoverDelayMs);
    });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(false);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(heard).not.toHaveBeenCalled();
    // With no note open, the key is left alone.
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", heard);
  });

  it("a press that ends without a click (a scroll, a drag) no longer holds back the focus note", () => {
    render(
      <IconTip name="Pass" note="Only one counts.">
        P
      </IconTip>
    );
    const button = screen.getByRole("button");
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.pointerCancel(button, { pointerType: "touch" });
    fireEvent.focus(button);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.blur(button);
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.blur(button);
    fireEvent.focus(button);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });

  it("opening one note drops another's pending hover, so two are never open", () => {
    vi.useFakeTimers();
    render(
      <>
        <IconTip name="First" note="One.">
          1
        </IconTip>
        <IconTip name="Second" note="Two.">
          2
        </IconTip>
      </>
    );
    const [first, second] = screen.getAllByRole("button");
    fireEvent.pointerEnter(first as HTMLElement, { pointerType: "mouse" });
    fireEvent.click(second as HTMLElement);
    act(() => {
      vi.advanceTimersByTime(hoverDelayMs * 2);
    });
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Second");
  });

  it("a flag is decorative and drawn in the side's colour", () => {
    const { container } = render(<Flag faction={{ color: "hsla(4, 45%, 47%, 1)", id: "republic" as FactionId }} />);
    const flag = container.querySelector("svg.flag");
    expect(flag).toHaveAttribute("aria-hidden", "true");
    expect(flag).toHaveAttribute("data-faction", "republic");
    expect(flag?.querySelector("rect")).toHaveAttribute("fill", "hsla(4, 45%, 47%, 1)");
  });
});
