import type { TerritoryId } from "../engine/types";
import type { MapPackage } from "../scenarios/loader";
import { pathRings, type Ring, type Shape, shapeOf } from "./shapes";

/**
 * Parses a map package's geometry once and returns the inner markup for the vector
 * layer. Bound regions become focusable territory buttons; everything else is inert context.
 * Selection and control styling is applied later through generated CSS, never by reparsing.
 */
export interface PreparedGeometry {
  readonly markup: string;
  /** Unstyled copies of each territory's region elements, used for highlight outlines. */
  readonly outlines: ReadonlyMap<TerritoryId, string>;
  /** The sea zones among `outlines` and `shapes`: drawn light and dashed, never with a land border. */
  readonly seaZones: ReadonlySet<TerritoryId>;
  /** Each territory's regions as polygons in map units, for fitting markers. */
  readonly shapes: ReadonlyMap<TerritoryId, Shape>;
}

export function prepareGeometry(
  svgSource: string,
  map: MapPackage,
  territoryName: (id: TerritoryId) => string,
  seaZonesSvg?: string
): PreparedGeometry {
  const sanitized = (source: string): Document => {
    const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
    for (const selector of [...map.stripSelectors, "script", "foreignObject", "style"]) {
      parsed.querySelectorAll(selector).forEach((element) => {
        element.remove();
      });
    }
    for (const element of parsed.querySelectorAll("*")) {
      for (const attribute of [...element.attributes]) {
        if (attribute.name.toLowerCase().startsWith("on")) element.removeAttribute(attribute.name);
      }
    }
    return parsed;
  };
  const document = sanitized(svgSource);
  const serializer = new XMLSerializer();
  const outlines = new Map<TerritoryId, string>();
  const rings = new Map<TerritoryId, Ring[]>();
  const zoneMarkup: string[] = [];
  const bind = (source: Document, regionId: string, territoryId: TerritoryId, sea: boolean): boolean => {
    const element = source.getElementById(regionId);
    if (element === null) return false;
    const outline = source.importNode(element, true);
    outline.removeAttribute("id");
    outline.removeAttribute("class");
    outline.removeAttribute("style");
    outline.querySelectorAll("[id]").forEach((child) => {
      child.removeAttribute("id");
    });
    outlines.set(territoryId, (outlines.get(territoryId) ?? "") + serializer.serializeToString(outline));
    const paths = [element, ...element.querySelectorAll("path")].filter((path) => path.localName === "path");
    rings.set(territoryId, [
      ...(rings.get(territoryId) ?? []),
      ...paths.flatMap((path) => pathRings(path.getAttribute("d") ?? ""))
    ]);
    const name = territoryName(territoryId);
    element.setAttribute("class", sea ? "map-region map-sea-zone" : "map-region");
    element.setAttribute("data-territory-id", territoryId);
    element.setAttribute("role", "button");
    element.setAttribute("tabindex", "0");
    // The name is spoken from the label; no hover title (a hover-only fact, and one element each).
    element.setAttribute("aria-label", name);
    if (sea) zoneMarkup.push(serializer.serializeToString(element));
    return true;
  };
  for (const [regionId, territoryId] of map.regions) bind(document, regionId, territoryId, false);
  const seaZones = new Set<TerritoryId>();
  if (seaZonesSvg !== undefined && map.seaZones !== undefined) {
    const zones = sanitized(seaZonesSvg);
    for (const [regionId, territoryId] of map.seaZones.regions) {
      if (bind(zones, regionId, territoryId, true)) seaZones.add(territoryId);
    }
    // The dashed line is drawn once along each border between zones, never along the coast.
    const borders = zones.getElementById("sea-zone-borders");
    if (borders !== null) {
      borders.setAttribute("class", "map-sea-zone-borders");
      borders.setAttribute("aria-hidden", "true");
      borders.removeAttribute("id");
      zoneMarkup.push(serializer.serializeToString(borders));
    }
  }
  return {
    // The zones come after the land, so Tab reaches the land first; they never overlap it, so a tap is the same.
    markup:
      [...document.documentElement.childNodes].map((node) => serializer.serializeToString(node)).join("") +
      (zoneMarkup.length === 0 ? "" : `<g class="map-sea-zones">${zoneMarkup.join("")}</g>`),
    outlines,
    seaZones,
    shapes: new Map([...rings].filter(([, list]) => list.length > 0).map(([id, list]) => [id, shapeOf(list)]))
  };
}

/** Recolors a NATO symbol's friendly fill for one faction and makes it scale to its box. */
export function prepareSymbol(svgSource: string, color: string): string {
  const document = new DOMParser().parseFromString(svgSource, "image/svg+xml");
  const root = document.documentElement;
  const width = root.getAttribute("width") ?? "600";
  const height = root.getAttribute("height") ?? "400";
  if (root.getAttribute("viewBox") === null) root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  root.removeAttribute("width");
  root.removeAttribute("height");
  root.setAttribute("aria-hidden", "true");
  root.setAttribute("focusable", "false");
  root.setAttribute("preserveAspectRatio", "xMidYMid meet");
  document
    .getElementById("Friendly Fill")
    ?.setAttribute(
      "style",
      `fill:${color};fill-opacity:0.92;stroke:hsla(25, 20%, 12%, 1);stroke-width:14;stroke-linejoin:miter`
    );
  document.querySelectorAll("[id]").forEach((element) => {
    element.removeAttribute("id");
  });
  return new XMLSerializer().serializeToString(root);
}
