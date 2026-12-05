// manifest-ui: a Manifest line of the turn report opens its item on World's Manifest tab.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../../../main/presentation/manifestWords";
import type { TurnOutcome } from "../../../main/engine/types";
import { outcomeItem } from "../../../main/screens/report/groups";
import { OutcomeSummary } from "../../../main/screens/ResultPanels";
import { openManifestItem, resetManifestSelection, selectManifestItem, useSelection } from "../../../main/screens/manifest/selection";
import { useWorldTab } from "../../../main/screens/shell/worldTab";
import { blue, front, item, red, resetScreen, started } from "./harness";
import { act } from "react";

afterEach(() => { cleanup(); resetScreen(); });

const done = (factionId: typeof red): TurnOutcome => ({ factionId, itemId: item("drill"), kind: "manifest-completed" });
const result = (outcomes: readonly TurnOutcome[]) => ({ finalState: started(), outcomes });

describe("the report's Manifest lines", () => {
  it("link to the item for the side's own lines, and only those", async () => {
    const onOpen = vi.fn();
    render(<OutcomeSummary onOpenItem={onOpen} result={result([done(red), { factionId: blue, itemId: item("depot-works"), kind: "manifest-completed" }])} scenario={front} viewer={red} />);
    const links = screen.getAllByRole("button", { name: /Show in Manifest/u });
    expect(links).toHaveLength(1);
    await userEvent.setup().click(links[0]!);
    expect(onOpen).toHaveBeenCalledWith("drill");
  });

  it("are plain text without a way to open", () => {
    render(<OutcomeSummary result={result([done(red)])} scenario={front} viewer={red} />);
    expect(screen.queryByRole("button", { name: /Show in Manifest/u })).toBeNull();
  });

  it("know the item of each kind of line", () => {
    const refused: TurnOutcome = { kind: "manifest-refused", order: { factionId: red, itemId: item("loan"), kind: "manifest", slot: 0 }, refusal: { code: "manifest-already-done" } };
    expect(outcomeItem(refused)).toBe("loan");
    expect(outcomeItem(done(red))).toBe("drill");
    expect(outcomeItem({ kind: "income" } as unknown as TurnOutcome)).toBeUndefined();
  });
});

describe("opening an item", () => {
  function Probe(): React.JSX.Element {
    const tab = useWorldTab();
    const { asked, itemId } = useSelection();
    return <p data-testid="probe">{`${tab} ${itemId ?? "none"} ${String(asked)}`}</p>;
  }

  it("selects the item and the Manifest tab, and asks again each time", () => {
    render(<Probe />);
    act(() => { openManifestItem(item("loan")); });
    expect(screen.getByTestId("probe")).toHaveTextContent("manifest loan 1");
    act(() => { openManifestItem(item("loan")); });
    expect(screen.getByTestId("probe")).toHaveTextContent("manifest loan 2");
    act(() => { selectManifestItem(item("loan")); selectManifestItem(undefined); });
    expect(screen.getByTestId("probe")).toHaveTextContent("manifest none 2");
    act(() => { resetManifestSelection(); });
    expect(screen.getByTestId("probe")).toHaveTextContent("manifest none 0");
  });
});
