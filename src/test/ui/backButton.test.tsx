// @vitest-environment jsdom
// The shared way back: to a path through the router, or by a card's own step without one.
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { BackButton } from "../../main/components/BackButton";
import { testStore } from "../support/support";

describe("BackButton", () => {
  it("goes to a path, as the quiet screen button", async () => {
    render(
      <MemoryRouter initialEntries={["/here"]}>
        <Routes>
          <Route element={<BackButton to="/there" />} path="/here" />
          <Route element={<p>Arrived</p>} path="/there" />
        </Routes>
      </MemoryRouter>
    );
    const back = screen.getByRole("button", { name: "Back" });
    expect(back).toHaveClass("secondary-button");
    await userEvent.setup().click(back);
    expect(screen.getByText("Arrived")).toBeInTheDocument();
  });

  it("takes a card's own step, with its words, outside any router", async () => {
    const onBack = vi.fn();
    render(<BackButton label="Other sides" look="card" onBack={onBack} />);
    const back = screen.getByRole("button", { name: "Other sides" });
    expect(back).toHaveClass("dip-back");
    await userEvent.setup().click(back);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("clicks as a screen's button, and stays silent as a card's", async () => {
    const store = testStore();
    const seen: string[] = [];
    const dispatch = store.dispatch;
    store.dispatch = ((action: { type: string }) => {
      seen.push(action.type);
      return dispatch(action);
    }) as typeof store.dispatch;
    render(
      <Provider store={store}>
        <BackButton label="Card" look="card" onBack={() => undefined} />
        <BackButton label="Screen" onBack={() => undefined} />
      </Provider>
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Card" }));
    expect(seen).not.toContain("audio/buttonClicked");
    await user.click(screen.getByRole("button", { name: "Screen" }));
    expect(seen).toContain("audio/buttonClicked");
  });
});
