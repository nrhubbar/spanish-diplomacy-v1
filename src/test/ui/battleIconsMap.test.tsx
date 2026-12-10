// @vitest-environment jsdom
// On the results map, a battle's icon keeps its spot and the unit boxes sit beside it.
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame } from "../../main/game/service";
import { CampaignMap } from "../../main/map/CampaignMap";
import { defaultLayers } from "../../main/map/layers/layerChoice";
import { intersects } from "../../main/map/placement";
import { staticMapView } from "../../main/map/view";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { seededEntropy } from "../../sim/entropy";
import { endedWith, faction, shippedRegistry, spainId } from "../support/support";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const rectOf = (element: HTMLElement, centred: boolean) => {
  const { height, left, top, width } = element.style;
  const w = parseFloat(width || "0");
  const h = parseFloat(height || "0");
  return {
    height: h || 24,
    width: w || 24,
    x: parseFloat(left) - (centred ? 12 : 0),
    y: parseFloat(top) - (centred ? 12 : 0)
  };
};

describe("the results map's battle icons (O1.2)", () => {
  it("draws each icon clear of every unit box and of the other icons, and a tap still opens its battle", async () => {
    const registry = shippedRegistry();
    const pkg = registry.require(spainId);
    const { scenario } = pkg;
    const seats = Object.fromEntries(
      scenario.factions.map((entry) => [
        entry.id,
        entry.id === faction("republic")
          ? { kind: "human" as const, playerId: "this-device" as never }
          : { kind: "computer" as const }
      ])
    );
    const fresh = createGame(
      scenario,
      { gameId: "g" as never, scenarioVersion: "test", seats, timerMinutes: 0 },
      0,
      seededEntropy(1)()
    );
    const report = endedWith(scenario, fresh, faction("republic"), []).report;
    if (report === undefined) throw new Error("no report");
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1440);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
    const assets = await registry.loadAssets(spainId);
    const onSelectTerritory = vi.fn();
    render(
      <CampaignMap
        assets={assets}
        game={report.finalState}
        layers={defaultLayers}
        scenarioPackage={pkg}
        view={{ ...staticMapView, onSelectTerritory, outcomes: report.outcomes }}
        viewer={faction("republic")}
        words={mapWords(scenario)}
      />
    );
    await screen.findByRole("application", { name: /map/u });
    const icons = [...document.querySelectorAll<HTMLElement>(".battle-icon")];
    expect(icons.length).toBeGreaterThan(0);
    // Each icon is a tooltip button named for its battle: "Battle for Madrid: Attacker repulsed".
    for (const icon of icons) expect(within(icon).getByRole("button")).toHaveAccessibleName(/^Battle for .+: \S/u);
    const boxes = [...document.querySelectorAll<HTMLElement>(".map-marker")]
      .filter((marker) => marker.dataset["level"] !== "4")
      .map((marker) => rectOf(marker, false));
    expect(boxes.length).toBeGreaterThan(0);
    const spots = icons
      .map((icon) => rectOf(icon, true))
      .map((rect) => ({ ...rect, height: 24 - 1e-3, width: 24 - 1e-3, x: rect.x + 5e-4, y: rect.y + 5e-4 }));
    for (const [index, spot] of spots.entries()) {
      for (const box of boxes) expect(intersects(spot, box)).toBe(false);
      for (const other of spots.slice(index + 1)) expect(intersects(spot, other)).toBe(false);
    }
    await userEvent.click(icons[0]!);
    expect(onSelectTerritory).toHaveBeenCalledWith(icons[0]!.dataset["territoryId"], "mouse");
  });

  it("tells each battle in a note a tap, focus or Escape opens and closes, and the tap still opens the battle", async () => {
    const registry = shippedRegistry();
    const pkg = registry.require(spainId);
    const { scenario } = pkg;
    const seats = Object.fromEntries(
      scenario.factions.map((entry) => [
        entry.id,
        entry.id === faction("republic")
          ? { kind: "human" as const, playerId: "this-device" as never }
          : { kind: "computer" as const }
      ])
    );
    const fresh = createGame(
      scenario,
      { gameId: "g" as never, scenarioVersion: "test", seats, timerMinutes: 0 },
      0,
      seededEntropy(1)()
    );
    const report = endedWith(scenario, fresh, faction("republic"), []).report;
    if (report === undefined) throw new Error("no report");
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1440);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
    const assets = await registry.loadAssets(spainId);
    const onSelectTerritory = vi.fn();
    render(
      <CampaignMap
        assets={assets}
        game={report.finalState}
        layers={defaultLayers}
        scenarioPackage={pkg}
        view={{ ...staticMapView, onSelectTerritory, outcomes: report.outcomes }}
        viewer={faction("republic")}
        words={mapWords(scenario)}
      />
    );
    await screen.findByRole("application", { name: /map/u });
    const icon = document.querySelector<HTMLElement>(".battle-icon")!;
    const button = within(icon).getByRole("button");
    const [place, result] = (button.getAttribute("aria-label") ?? "").replace(/^Battle for /u, "").split(": ");
    expect(screen.queryByRole("tooltip")).toBeNull();
    await userEvent.click(button);
    const note = screen.getByRole("tooltip");
    expect(note).toHaveTextContent(`Battle for ${place ?? ""} ${result ?? ""}`);
    expect(button).toHaveAttribute("aria-describedby", note.id);
    expect(onSelectTerritory).toHaveBeenCalledWith(icon.dataset["territoryId"], "mouse");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
    // Keyboard focus shows the same note.
    act(() => {
      button.blur();
    });
    act(() => {
      button.focus();
    });
    expect(screen.getByRole("tooltip")).toHaveTextContent(result ?? "");
  });
});
