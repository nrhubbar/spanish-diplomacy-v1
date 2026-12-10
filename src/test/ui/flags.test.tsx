// @vitest-environment jsdom
// Each side's period flag, as scenario data drawn by one component.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Flag } from "../../main/components/Flag";
import type { FactionDefinition, FactionId, FlagLayer, ScenarioId } from "../../main/engine/types";
import { flagSchema } from "../../main/scenarios/schema/flagSchema";
import { shippedRegistry, spainId } from "../support/support";

afterEach(cleanup);

const napoleonId = "third-coalition-1805" as ScenarioId;

describe("flag data (item 4)", () => {
  it("accepts hsla and hex colours and reads typed layers", () => {
    const parsed = flagSchema.parse({
      ratio: [2, 1],
      layers: [
        { "@type": "field", "@data": { colour: "#112233" } },
        {
          "@type": "hstripes",
          "@data": { colours: ["hsla(354, 75%, 42%, 1)", "hsla(47, 95%, 52%, 0.5)"], weights: [1, 2] }
        }
      ]
    });
    expect(parsed.layers).toEqual([
      { colour: "#112233", kind: "field" },
      { colours: ["hsla(354, 75%, 42%, 1)", "hsla(47, 95%, 52%, 0.5)"], kind: "hstripes", weights: [1, 2] }
    ]);
  });

  it.each([
    ["a named colour", { layers: [{ "@type": "field", "@data": { colour: "red" } }] }],
    ["an rgb colour", { layers: [{ "@type": "field", "@data": { colour: "rgb(1, 2, 3)" } }] }],
    ["an unknown shape", { layers: [{ "@type": "eagle", "@data": { colour: "#000000" } }] }],
    ["no layers", { layers: [] }],
    [
      "a position off the flag",
      { layers: [{ "@type": "disc", "@data": { colour: "#000000", cx: 1.5, cy: 0.5, r: 0.2 } }] }
    ],
    ["one stripe", { layers: [{ "@type": "vstripes", "@data": { colours: ["#000000"] } }] }],
    [
      "weights that do not match the colours",
      { layers: [{ "@type": "hstripes", "@data": { colours: ["#000000", "#ffffff"], weights: [1, 2, 1] } }] }
    ]
  ])("refuses %s", (_name, flag) => {
    expect(flagSchema.safeParse(flag).success).toBe(false);
  });

  it("gives every side of both shipped scenarios a flag, each one distinct", () => {
    for (const id of [spainId, napoleonId]) {
      const { factions } = shippedRegistry().require(id).scenario;
      expect(
        factions.filter((faction) => faction.flag === undefined).map((faction) => faction.id),
        id
      ).toEqual([]);
      expect(new Set(factions.map((faction) => JSON.stringify(faction.flag))).size, id).toBe(factions.length);
    }
  });
});

describe("Flag (item 4)", () => {
  const side = (flag?: FactionDefinition["flag"]) => ({
    color: "hsla(4, 45%, 47%, 1)",
    id: "north" as FactionId,
    ...(flag === undefined ? {} : { flag })
  });
  const draw = (...layers: readonly FlagLayer[]) =>
    render(<Flag faction={side({ layers, ratio: [2, 1] })} />).container.querySelector("svg.flag");

  it("falls back to a plain field in the side's colour", () => {
    const flag = render(<Flag faction={side()} />).container.querySelector("svg.flag");
    expect(flag).toHaveAttribute("viewBox", "0 0 150 100");
    expect(flag?.querySelectorAll("rect")).toHaveLength(1);
  });

  it("draws stripes by weight, crosses, saltires, cantons, discs, crescents and lozenges", () => {
    const stripes = draw({ colours: ["#ff0000", "#ffff00", "#ff0000"], kind: "hstripes", weights: [1, 2, 1] });
    expect(stripes).toHaveAttribute("viewBox", "0 0 200 100");
    expect(
      [...stripes!.querySelectorAll("rect")].map((rect) => [rect.getAttribute("y"), rect.getAttribute("height")])
    ).toEqual([
      ["0", "25"],
      ["25", "50"],
      ["75", "25"]
    ]);
    const bars = draw({ colours: ["#0000ff", "#ffffff"], kind: "vstripes" });
    expect([...bars!.querySelectorAll("rect")].map((rect) => rect.getAttribute("width"))).toEqual(["100", "100"]);
    expect(draw({ colour: "#ffffff", kind: "cross", width: 0.2, x: 0.375 })!.querySelectorAll("rect")).toHaveLength(2);
    const couped = draw({ colour: "#ffffff", kind: "cross", length: 0.6, width: 0.2 })!.querySelectorAll("rect");
    expect(couped[0]).toHaveAttribute("height", "60");
    expect(draw({ colour: "#ffffff", kind: "saltire", width: 0.2 })!.querySelectorAll("line")).toHaveLength(2);
    expect(draw({ colour: "#000000", h: 0.5, kind: "canton", w: 0.4 })!.querySelector("rect")).toHaveAttribute(
      "width",
      "80"
    );
    expect(
      draw({ colour: "#000000", cx: 0.5, cy: 0.5, kind: "disc", r: 0.25 })!.querySelector("circle")
    ).toHaveAttribute("r", "25");
    const crescent = draw({ colour: "#ffffff", cx: 0.4, cy: 0.5, kind: "crescent", r: 0.25, star: true });
    expect(crescent!.querySelector("mask")).not.toBeNull();
    expect(crescent!.querySelector("polygon")).not.toBeNull();
    expect(
      draw({ colour: "#ffffff", cx: 0.4, cy: 0.5, kind: "crescent", r: 0.25 })!.querySelector("polygon")
    ).toBeNull();
    expect(
      draw({ colours: ["#ffffff", "#0000ff"], columns: 3, kind: "lozenges", rows: 2 })!.querySelectorAll("polygon")
    ).toHaveLength(6);
  });

  it("draws the Cross of Burgundy as two knotted staves", () => {
    const flag = draw({ colour: "#ff0000", h: 0.4, kind: "burgundy-cross", w: 0.3, width: 0.07, x: 0.35, y: 0.3 });
    expect(flag!.querySelectorAll("line")).toHaveLength(10);
  });

  it("draws every shipped side's flag from its layers", () => {
    for (const id of [spainId, napoleonId]) {
      for (const faction of shippedRegistry().require(id).scenario.factions) {
        const { container, unmount } = render(<Flag faction={faction} />);
        expect(container.querySelector("svg.flag")?.childElementCount, faction.id).toBe(faction.flag?.layers.length);
        unmount();
      }
    }
  });
});
