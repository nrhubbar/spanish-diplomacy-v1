// The sea branches of the map's words and text, the port's figures, and the registry's zone svg.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type TerritoryMarker, markerRowText, territoryMarkers } from "../../main/map/markers";
import { enemySides, forcesText } from "../../main/presentation/card/forces";
import { factGrid } from "../../main/presentation/card/placeFacts";
import { glyphs } from "../../main/presentation/words/glyphs";
import { createScenarioRegistry, type PackageSources } from "../../main/scenarios/registry";
import { PackageValidationError } from "../../main/scenarios/loader";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { t } from "../../main/i18n";
import "../../main/i18n/en/shell";
import "../../main/i18n/en/card";
import { modularMap } from "../support/modularFixture";
import { seaBoard, seaDocument, seaWorld, side, zone } from "../support/seaFixture";

const scenario = seaWorld();
const blue = side("blue");
const red = side("red");
const state = seaBoard(scenario, [
  ["foot-b", "blue", "harbor", "foot"],
  ["ship-b", "blue", "harbor", "ship-of-the-line"],
  ["ship-r", "red", "harbor", "ship-of-the-line"],
  ["ship-b2", "blue", "east-sea", "ship-of-the-line"]
]);

describe("ships fight only at sea", () => {
  const harbor = Object.values(state.units).filter((unit) => unit.territoryId === zone("harbor"));
  const soldiers = harbor.filter((unit) => unit.id === "foot-b");

  it("adds nothing to a port's figures: soldiers' only, the ships counted apart", () => {
    const row = territoryMarkers(scenario, state)
      .find((marker) => marker.territoryId === zone("harbor"))
      ?.rows.find((each) => each.factionId === blue);
    const alone = territoryMarkers(scenario, seaBoard(scenario, [["foot-b", "blue", "harbor", "foot"]]))[0]?.rows[0];
    expect(row).toMatchObject({ attack: alone?.attack, count: 1, defence: alone?.defence, ships: 1 });
    expect(
      forcesText(
        scenario,
        state,
        harbor.filter((unit) => unit.factionId === blue)
      )
    ).toBe(
      forcesText(scenario, state, soldiers).replace(
        t("card.countUnits", { count: 1 }),
        t("card.countBoth", { ships: t("card.countShips", { count: 1 }), units: t("card.countUnits", { count: 1 }) })
      )
    );
    const attack = factGrid(scenario, state, blue, zone("harbor")).find((fact) => fact.kind === "attack");
    expect(attack?.value).toBe(String(alone?.attack));
  });

  it("show a fleet's own figures in a port with no soldiers, as a bare count", () => {
    const [theirs] = enemySides(scenario, state, blue, zone("harbor"));
    expect(theirs).toMatchObject({ attack: 0, defence: 0, ships: 1, units: 0 });
    const lone = territoryMarkers(scenario, state).find((marker) => marker.territoryId === zone("harbor"));
    const fleet = lone?.rows.find((each) => each.factionId === red);
    expect(markerRowText(fleet ?? { aircraft: 0, attack: 0, count: 0, defence: 0 })).toBe(`${glyphs.anchor}1`);
  });

  it("count in full at sea", () => {
    const row = territoryMarkers(scenario, state).find((marker) => marker.territoryId === zone("east-sea"))?.rows[0];
    expect(row?.attack).toBeGreaterThan(0);
    expect(markerRowText(row ?? { aircraft: 0, attack: 0, count: 0, defence: 0 })).toContain(glyphs.anchor);
  });
});

describe("a marker's text and spoken words with ships", () => {
  const row = { aircraft: 0, attack: 6, color: "x", count: 0, defence: 6, factionId: blue, ships: 2 };

  it("prints the ship count at the wide level, and at the compact level only beside no soldiers", () => {
    expect(markerRowText({ ...row, count: 3 }, { aircraft: false })).toBe("6-6");
    expect(markerRowText({ ...row, count: 3 })).toBe(`6-6 ${glyphs.anchor}2`);
    expect(markerRowText(row, { aircraft: false })).toBe(`6-6 ${glyphs.anchor}2`);
  });

  it("says ships, soldiers and ships, and the aircraft after them", () => {
    const words = (marker: TerritoryMarker): string => mapWords(scenario).marker(marker);
    const place = zone("east-sea");
    const name = scenario.factions.find((faction) => faction.id === blue)?.name ?? "";
    const values = { attack: 6, defence: 6, ships: 2, side: name, units: 3 };
    expect(words({ rows: [row], territoryId: place })).toContain(t("shell.map.rowShips", values));
    expect(words({ rows: [{ ...row, count: 3 }], territoryId: place })).toContain(t("shell.map.rowUnitsShips", values));
    expect(words({ rows: [{ ...row, aircraft: 1 }], territoryId: place })).toContain(
      t("shell.map.rowAircraftTail", { aircraft: 1 })
    );
  });
});

describe("the registry's sea zone svg", () => {
  const zoneIds = ["west-sea", "mid-sea", "east-sea", "north-sea"];
  const assets = {
    geometry: "src/test/fixtures/scenarios/tiny-front/geometry.svg",
    symbol: "src/test/fixtures/scenarios/tiny-front/foot.svg",
    zones: "src/test/fixtures/scenarios/tiny-front/zones.svg"
  };

  function registry(zonesSvg: string) {
    const map = modularMap() as Record<string, unknown>;
    const symbols = map["unitSymbols"] as Record<string, string>;
    const sources: PackageSources = {
      maps: {
        "pkg/map.json": {
          ...map,
          seaZones: {
            entries: Object.fromEntries(
              zoneIds.map((id) => [id, { label: { tier: "detail", x: 100, y: 90 }, unitAnchor: { x: 100, y: 100 } }])
            ),
            svg: assets.zones
          },
          unitSymbols: {
            ...symbols,
            frigate: assets.symbol,
            gunboat: assets.symbol,
            "ship-of-the-line": assets.symbol
          }
        }
      },
      rawAssets: {
        [assets.geometry]: () => Promise.resolve(read(assets.geometry)),
        [assets.symbol]: () => Promise.resolve(read(assets.symbol)),
        [assets.zones]: () => Promise.resolve(zonesSvg)
      },
      scenarios: { "pkg/scenario.json": { ...seaDocument(), map: "./map.json" } },
      urlAssets: {}
    };
    return createScenarioRegistry(sources);
  }

  const read = (path: string): string => readFileSync(join(process.cwd(), path), "utf8");
  const regionsFor = (ids: readonly string[]): string =>
    `<svg xmlns="http://www.w3.org/2000/svg">${ids.map((id) => `<path id="zone-${id}" d="M0 0L10 0L10 10Z"/>`).join("")}</svg>`;

  it("loads the zones' svg, and refuses one missing a listed zone", async () => {
    const good = registry(regionsFor(zoneIds));
    expect(good.problems).toEqual([]);
    const loaded = await good.loadAssets(good.list()[0]?.id as never).catch((error: unknown) => error);
    expect(loaded).not.toBeInstanceOf(PackageValidationError);
    expect((loaded as { seaZonesSvg?: string }).seaZonesSvg).toContain("zone-west-sea");
    const bad = registry(regionsFor(zoneIds.slice(1)));
    await expect(bad.loadAssets(bad.list()[0]?.id as never)).rejects.toThrow(PackageValidationError);
    await expect(bad.loadAssets(bad.list()[0]?.id as never)).rejects.toThrow(assets.zones);
  });
});
