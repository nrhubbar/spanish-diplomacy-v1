// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type JSX, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHoldStill } from "../../main/screens/cards/holdStill";

/** A card body whose button's top on the screen is `top()`, and a press that adds a row above it. */
function Card({ hold }: { readonly hold: boolean }): JSX.Element {
  const holdStill = useHoldStill();
  const [rows, setRows] = useState(0);
  return (
    <div className="card-body" data-testid="body">
      {Array.from({ length: rows }, (_, index) => (
        <p key={index}>row</p>
      ))}
      <button
        onClick={(event) => {
          if (hold) holdStill(event.currentTarget);
          setRows(rows + 1);
        }}
        type="button"
      >
        More
      </button>
    </div>
  );
}

describe("a pressed control holds still (Revision 2, Revision 3 item 12)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  /** Each row drawn above the button moves it 40 px down the screen, less what the body scrolled. */
  function place(): void {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(this: Element) {
      const body = this.closest(".card-body");
      const above = body?.querySelectorAll("p").length ?? 0;
      return { top: 100 + above * 40 - (body?.scrollTop ?? 0) } as DOMRect;
    });
  }

  it("scrolls the card by what was added above the control", async () => {
    place();
    render(<Card hold />);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByTestId("body").scrollTop).toBe(40);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByTestId("body").scrollTop).toBe(80);
  });

  it("leaves the scroll alone when nothing was held, or nothing moved", async () => {
    place();
    render(<Card hold={false} />);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByTestId("body").scrollTop).toBe(0);
  });
});
