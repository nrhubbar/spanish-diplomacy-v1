import { unitKindIn } from "../engine/air/pieces";
import type { GameState, Scenario, UnitKind } from "../engine/types";
import { t } from "../i18n";
import "../i18n/en/shell";

/** U13 (Q-R2-8): the map's layers, their names, and the presets that switch several at once. */

/** The layers the player can switch, in the More menu's order. */
export const layerIds = ["sub-territories", "rail", "roads", "order-lines", "battles"] as const;
export type LayerId = (typeof layerIds)[number];

/** Each layer's name in the current language, read when shown. */
export const layerLabels: Readonly<Record<LayerId, string>> = {
  get battles() {
    return t("shell.layer.battles");
  },
  get "order-lines"() {
    return t("shell.layer.orderLines");
  },
  get rail() {
    return t("shell.layer.rail");
  },
  get roads() {
    return t("shell.layer.roads");
  },
  get "sub-territories"() {
    return t("shell.layer.districts");
  }
};

export const presetIds = ["orders", "logistics", "economy"] as const;
export type PresetId = (typeof presetIds)[number];

const presets: Readonly<Record<PresetId, readonly LayerId[]>> = {
  economy: ["sub-territories"],
  logistics: ["sub-territories", "rail", "roads"],
  orders: ["sub-territories", "rail", "order-lines", "battles"]
};

/** The layers a preset turns on; every other layer is off. */
export function presetLayers(id: PresetId): readonly LayerId[] {
  return presets[id];
}

/** The map as it opens: the Orders preset, which is the map as it was before layers existed. */
export const defaultLayers: readonly LayerId[] = presetLayers("orders");

/** The preset these layers match exactly, if any. */
export function activePreset(layers: readonly LayerId[]): PresetId | undefined {
  const on = new Set(layers);
  return presetIds.find((id) => presets[id].length === on.size && presets[id].every((layer) => on.has(layer)));
}

/** The layers with one switched the other way, in `layerIds` order. */
export function toggleLayer(layers: readonly LayerId[], id: LayerId): readonly LayerId[] {
  const on = new Set(layers);
  if (on.has(id)) on.delete(id);
  else on.add(id);
  return layerIds.filter((layer) => on.has(layer));
}

/** The kinds of unit standing on the board, for the legend. */
export function kindsOnBoard(scenario: Scenario, state: Pick<GameState, "raised" | "units">): ReadonlySet<UnitKind> {
  return new Set(Object.values(state.units).map((unit) => unitKindIn(scenario, state.raised, unit.id)));
}
