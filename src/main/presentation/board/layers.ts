import { unitKind } from "../../engine/units/lookup";
import type { GameState, Scenario, UnitKind } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/shell";

/** The map's layers and their names. */

/** The layers the player can switch, in Settings' order. */
export const layerIds = ["units", "sub-territories", "rail", "roads", "order-lines", "battles"] as const;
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
  },
  get units() {
    return t("shell.layer.units");
  }
};

/** The map as it opens: the units, districts, rail, orders and battles, the map as it was before layers could be switched. */
export const defaultLayers: readonly LayerId[] = ["units", "sub-territories", "rail", "order-lines", "battles"];

/** The layers with one switched the other way, in `layerIds` order. */
export function toggleLayer(layers: readonly LayerId[], id: LayerId): readonly LayerId[] {
  const on = new Set(layers);
  if (on.has(id)) on.delete(id);
  else on.add(id);
  return layerIds.filter((layer) => on.has(layer));
}

/** The kinds of unit standing on the board, for the legend. */
export function kindsOnBoard(scenario: Scenario, state: Pick<GameState, "raised" | "units">): ReadonlySet<UnitKind> {
  return new Set(Object.values(state.units).map((unit) => unitKind(scenario, state.raised, unit.id)));
}
