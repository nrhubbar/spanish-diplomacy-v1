/**
 * U-29: one engine query for what a faction can do here and where it can go, in codes. The
 * place card, the target lists, the forecast and the computer player's tests all read these.
 */
export type {
  ActionKind,
  ActionOffer,
  ActionSubject,
  Availability,
  BuildChoice,
  ForceOffer,
  Operation,
  RecruitChoice,
  RouteChoice,
  TargetOffer,
  TargetRef,
  TargetRequest
} from "./types";
export { isMissionAction, missionActions } from "./types";
export { actionsFor, groundOf } from "./units";
export { targetsFor } from "./targets";
export { forcesFor, operationOn } from "./forces";
export { buildChoices, recruitChoices } from "./production";
export { canMove, moveOrdersAlong, plannedMoves, routeLegs } from "./plan";
export { destinations } from "./routes";
