import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FactionId } from "../../main/engine/types";
import { DieChip, DieIcon } from "../../main/components/DieChip";
import { Flag } from "../../main/components/Flag";
import { hoverDelayMs, IconTip } from "../../main/components/IconTip";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Revision 3 shared pieces", () => {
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
    expect(chips[2]).toHaveTextContent("+3 on the die");
  });

  it("the die icon alone is spoken only when named", () => {
    render(<DieIcon label="Roll" />);
    expect(screen.getByRole("img", { name: "Roll" })).toHaveAttribute("data-icon", "die");
  });

  it("an icon tip opens on click, closes on a second click or Escape, one at a time", () => {
    render(
      <>
        <IconTip name="Barricades" note="Takes 2 off the attacker's roll.">B</IconTip>
        <IconTip name="Attack" note="What these units add.">A</IconTip>
      </>
    );
    const barricades = screen.getByRole("button", { name: "Barricades: what this means" });
    const attack = screen.getByRole("button", { name: "Attack: what this means" });
    fireEvent.click(barricades);
    expect(barricades).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Barricades Takes 2 off the attacker's roll.");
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
    render(<IconTip name="Weather" note="Mud takes 3 off.">W</IconTip>);
    const button = screen.getByRole("button");
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.focus(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Mud takes 3 off.");
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.click(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("an icon tip shows on focus, hides on blur, and shows after a mouse rests on it", () => {
    vi.useFakeTimers();
    render(<IconTip name="Pass" note="Only one counts.">P</IconTip>);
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

  it("a flag is decorative and drawn in the side's colour", () => {
    const { container } = render(<Flag faction={{ color: "hsla(4, 45%, 47%, 1)", id: "republic" as FactionId }} />);
    const flag = container.querySelector("svg.flag");
    expect(flag).toHaveAttribute("aria-hidden", "true");
    expect(flag).toHaveAttribute("data-faction", "republic");
    expect(flag?.querySelector("rect")).toHaveAttribute("fill", "hsla(4, 45%, 47%, 1)");
  });
});
