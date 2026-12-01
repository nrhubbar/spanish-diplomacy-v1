import type { MoveRoute } from "../engine/movement/routes";
import type { MoveMode } from "../engine/network/reach";
import type { MoveLeg } from "../engine/types";

/** The game's own words for the move modes; a scenario may name them its own way (`features.ts`, `moveModeName`). */
export const modeNames: Readonly<Record<MoveMode, string>> = { march: "March", motor: "Motor", rail: "Rail", sea: "Sea" };

/** The legs an order carries for a route: none for a plain step (CT-6), as Move planning does. */
export function orderLegs(route: Pick<MoveRoute, "legs" | "shape">): readonly MoveLeg[] | undefined {
  return route.shape === "step" ? undefined : route.legs;
}
