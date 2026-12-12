import type { GameState } from "../../engine/types";
import type { ScenarioPackage } from "../../scenarios/loader";
import type { semanticLevel } from "../camera";
import type { MapView } from "../view";

/** What every map layer is given, in screen space like the counters. */
export interface MapLayerProps {
  readonly game: GameState;
  readonly level: ReturnType<typeof semanticLevel>;
  readonly scenarioPackage: ScenarioPackage;
  /** The map package's unit symbols by unit type (counters and the air layer). */
  readonly unitSymbols: ReadonlyMap<string, string>;
  /** A map point on screen; with `near`, at its copy nearest that point's on a whole-world map (a line's far end). */
  readonly toScreen: (
    point: { readonly x: number; readonly y: number },
    near?: { readonly x: number; readonly y: number }
  ) => { readonly x: number; readonly y: number };
  readonly view: MapView;
  /**
   * The shifts, in map units, of the copies of the map in view (`worldCopies`): only `0` except
   * where the view crosses the far side of a whole-world map. Absent: `[0]`.
   */
  readonly copies?: readonly number[];
  /** A map point on screen in the map's own turn, never moved to a nearer copy: for whole shapes drawn per copy. Absent: `toScreen`. */
  readonly toScreenFlat?: (point: { readonly x: number; readonly y: number }) => {
    readonly x: number;
    readonly y: number;
  };
}
