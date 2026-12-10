import type { JSX } from "react";
import type { Scenario } from "../../engine/types";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { type LayerId, layerIds, layerLabels, toggleLayer } from "../../presentation/board/layers";
import { scenarioFeatures } from "../../presentation/rules/features";
import { mapLayersChosen } from "../../state/mapLayersSlice";

/** The layers a scenario can draw: rail only where its data has rail. */
export function layersFor(scenario: Scenario): readonly LayerId[] {
  const { rail } = scenarioFeatures(scenario);
  return layerIds.filter((layer) => layer !== "rail" || rail);
}

/** Map layers under More: one switch a layer, nothing else. */
export function LayerSwitches({ scenario }: { readonly scenario: Scenario }): JSX.Element {
  const dispatch = useAppDispatch();
  const chosen = useAppSelector((state) => state.mapLayers.chosen);
  return (
    <ul className="choice-rows plain-list">
      {layersFor(scenario).map((layer) => (
        <li key={layer}>
          <label className="choice-row">
            <input
              checked={chosen.includes(layer)}
              onChange={() => dispatch(mapLayersChosen(toggleLayer(chosen, layer)))}
              role="switch"
              type="checkbox"
            />
            {layerLabels[layer]}
          </label>
        </li>
      ))}
    </ul>
  );
}
