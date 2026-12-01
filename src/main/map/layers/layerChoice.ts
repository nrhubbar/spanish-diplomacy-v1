import type { RoadLevel } from "../../engine/types";
import type { MapView } from "../view";
import { type LayerId, layerIds } from "../../presentation/mapLayers";

export * from "../../presentation/mapLayers";

/** Where the layers control sits: under a side pane, or as one button on a phone. */
export type PaneLayout = "side" | "sheet";

/**
 * U13 (Q-R2-8): the map's layers, the presets that switch several at once, the layers an order
 * in progress switches on by itself, and the zoom past which every sub-territory border shows.
 * The toolbar, the legend and the layers read these; nothing here touches the DOM.
 */

/** What an order in progress is, as the map view tells it. */
type OrderContext = Pick<MapView, "destinationIds" | "selectedAircraftId" | "selectedUnitIds">;

/**
 * The layers an order in progress switches on by itself: the rail while armies are selected
 * (where they can ride), the rail, roads and order lines while their destination is chosen, and
 * the order lines while an aircraft's mission is chosen.
 */
export function autoLayers(view: OrderContext): readonly LayerId[] {
  if (view.destinationIds.length > 0 && view.selectedUnitIds.size > 0) return ["rail", "roads", "order-lines"];
  if (view.selectedUnitIds.size > 0) return ["rail"];
  if (view.selectedAircraftId !== undefined) return ["order-lines"];
  return [];
}

/** The layers drawn: the player's choice plus what the order in progress switches on. The choice itself is kept. */
export function shownLayers(chosen: readonly LayerId[], view: OrderContext): readonly LayerId[] {
  const on = new Set([...chosen, ...autoLayers(view)]);
  return layerIds.filter((layer) => on.has(layer));
}


/** Note 4: every sub-territory's border and name show past this zoom (250%). */
const subTerritoryBorderZoom = 2.5;

export function showsSubTerritoryBorders(zoom: number, layers: readonly LayerId[]): boolean {
  return layers.includes("sub-territories") && zoom > subTerritoryBorderZoom;
}

/** How a road is drawn, in screen pixels: main roads solid and heavier, tracks faint and dashed. */
export interface RoadStyle {
  readonly dash: string | undefined;
  readonly opacity: number;
  readonly width: number;
}

export function roadStyle(level: RoadLevel): RoadStyle {
  return level === "main"
    ? { dash: undefined, opacity: 0.7, width: 1.8 }
    : { dash: "3 3", opacity: 0.45, width: 1 };
}
