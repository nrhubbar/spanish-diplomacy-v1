// @vitest-environment jsdom
// The card's own pieces. One button per row with its icon, the facts grid's icons
// spoken by their names, and an icon for any order kind, a later one included.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FactIcon } from "../../main/components/icons/factIcons";
import { OrderIcon } from "../../main/components/icons/orderIcons";
import type { WeatherId } from "../../main/engine/types";
import { ActionRows } from "../../main/screens/cards/ActionRows";
import { UnitList } from "../../main/screens/cards/UnitList";
import { unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/diplomacyScreen";
import "../../main/i18n/en/card";

afterEach(cleanup);

describe("the card's row pieces", () => {
  it("draws an order's icon by its kind, and the plain chevron for a kind it does not know", () => {
    const { container } = render(
      <>
        <OrderIcon kind="move" />
        <OrderIcon kind="salute" />
        <OrderIcon kind="constructor" />
      </>
    );
    expect(Array.from(container.querySelectorAll("svg")).map((icon) => icon.getAttribute("data-icon"))).toEqual([
      "move",
      "order",
      "order"
    ]);
  });

  it("draws Air Support as a plane with a bomb falling from it, apart from the plane of Fly and the arrow of Move", () => {
    const { container } = render(
      <>
        <OrderIcon kind="support" />
        <OrderIcon kind="fly" />
        <OrderIcon kind="move" />
      </>
    );
    const [support, fly, move] = Array.from(container.querySelectorAll("svg"));
    expect(support).toHaveAttribute("data-icon", "support");
    expect(support).toHaveAttribute("aria-hidden", "true");
    expect(support).toHaveAttribute("viewBox", "0 0 24 24");
    // The plane (body, wings, tail), the bomb and its fins: five strokes, not Fly's one or Move's arrow.
    const drawing = (icon: Element | undefined): string => icon?.querySelector("path")?.getAttribute("d") ?? "";
    expect(drawing(support).match(/M/gu)).toHaveLength(5);
    expect(drawing(support)).not.toBe(drawing(fly));
    expect(drawing(support)).not.toBe(drawing(move));
  });

  it("speaks a fact's icon by its name, the weather's own icon included", () => {
    render(
      <>
        <FactIcon kind="attack" label="Attack" />
        <FactIcon kind="weather" label="Weather" weatherId={"rain" as WeatherId} />
        <FactIcon kind="weather" label="Sky" />
      </>
    );
    expect(screen.getByRole("img", { name: "Attack" })).toHaveAttribute("data-icon", "attack");
    expect(screen.getByRole("img", { name: "Weather" }).querySelector("[data-weather='rain']")).not.toBeNull();
    expect(screen.getByRole("img", { name: "Sky" })).toHaveAttribute("data-icon", "weather");
  });

  it("makes each button a row with its icon, greys one with its reason, and says when one is open or on", async () => {
    const user = userEvent.setup();
    const pressed = vi.fn();
    const { container } = render(
      <ActionRows
        label="Orders"
        rows={[
          { icon: "move", id: "move", label: "Move", main: true, onPress: pressed },
          { icon: "replenish", id: "replenish", label: "Replenish", onPress: pressed, reason: "Full." },
          { expanded: false, icon: "route", id: "route", label: "Route", onPress: pressed },
          { icon: "add", id: "add", label: "Add", onPress: pressed, pressed: true }
        ]}
      />
    );
    expect(screen.getByRole("list", { name: "Orders" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Move" }));
    await user.click(screen.getByRole("button", { name: /^Replenish/u }));
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Move" })).toHaveAttribute("data-main", "true");
    expect(screen.getByRole("button", { name: /^Replenish/u })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Route" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: t("diplomacyScreen.add") })).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelectorAll(".action-row .line-icon")).toHaveLength(4);
    cleanup();
    expect(render(<ActionRows rows={[]} />).container).toBeEmptyDOMElement();
  });

  it("lists units as one line each: tick, marker, name, attack-defence, then Change order and Details as named icon buttons", async () => {
    const user = userEvent.setup();
    const ticked = vi.fn();
    const swapped = vi.fn();
    const rows = [
      { attack: 4, defence: 6, detail: "Infantry", name: "First", unitId: unit("first") },
      {
        color: "hsla(0, 60%, 48%, 1)",
        detail: "Guns",
        name: "Second",
        order: "Ordered to Madrid",
        symbol: "artillery" as const,
        unitId: unit("second")
      }
    ];
    render(
      <UnitList
        details={(id) => <p>Table of {id}</p>}
        label="Units"
        onTick={ticked}
        rows={rows}
        ticked={new Set([unit("second")])}
      />
    );
    expect(screen.getByRole("checkbox", { name: "First" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Second" })).toBeChecked();
    expect(screen.getByText("4-6")).toBeVisible();
    await user.click(screen.getByText("First"));
    expect(ticked).toHaveBeenCalledWith(unit("first"));
    expect(screen.getByText(t("card.unitMoving", { place: "Madrid" }))).toBeVisible();
    const details = screen.getByRole("button", { name: t("card.detailsOf", { name: "Second" }) });
    expect(details).toHaveAttribute("aria-expanded", "false");
    await user.click(details);
    expect(details).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Table of second")).toBeVisible(); // wording-ok: text written in the test, not catalog wording
    await user.click(details);
    expect(screen.queryByText("Table of second")).toBeNull(); // wording-ok: text written in the test, not catalog wording
    cleanup();
    render(<UnitList label="Ordered" onSwap={swapped} rows={rows} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: t("card.swapOf", { name: "First" }) }));
    expect(swapped).toHaveBeenCalledWith(unit("first"));
    cleanup();
    render(<UnitList label="Theirs" rows={rows} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.querySelectorAll(".nato-marker")).toHaveLength(2);
  });
});
