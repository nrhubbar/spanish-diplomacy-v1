import type { AttackEstimate } from "../combat/estimate";
import type { MoveRoute } from "../movement/routes";
import type { MoveMode } from "../network/reach";
import type { AirMission, BuildProject, Refusal, SubTerritoryId, TerritoryId, UnitId, UnitTypeId } from "../types";

/**
 * U-29: what a faction can do with a place or a unit this turn, and where it can go, as data.
 * Every answer is a code (`Refusal`), never words; `presentation` words them.
 */

/** The actions a place card or a unit card offers. */
export type ActionKind =
  | "move" | "withdraw" | "dig-in" | "replenish" | "disband" // the units in a place you hold
  | "invade" | "reinforce" // target first: send forces into this place
  | "recruit" | "build" // a place you hold
  | "fly" | "sack"; // a unit subject: an aircraft, a general

export type Availability = { readonly ok: true } | { readonly ok: false; readonly refusal: Refusal };

export interface ActionOffer {
  readonly kind: ActionKind;
  readonly availability: Availability;
  /** The units it would apply to (empty for recruit and build). */
  readonly unitIds: readonly UnitId[];
  /** Why a forecast is needed for a kind that is otherwise one tap. */
  readonly loses?: "works" | "units";
}

/** What `actionsFor` is asked about: a place (all of the faction's units there, or those chosen), or one unit. */
export type ActionSubject =
  | { readonly kind: "place"; readonly territoryId: TerritoryId; readonly unitIds?: readonly UnitId[] }
  | { readonly kind: "unit"; readonly unitId: UnitId };

export type TargetRef =
  | { readonly kind: "territory"; readonly territoryId: TerritoryId }
  | { readonly kind: "district"; readonly subTerritoryId: SubTerritoryId };

/** One way to a target; `modeId` is the move mode the route is (March, Motor, Rail or Sea). */
export interface RouteChoice {
  readonly route: MoveRoute;
  readonly modeId: MoveMode;
}

export interface TargetOffer {
  readonly target: TargetRef;
  readonly relation: "attack" | "join-battle" | "reinforce" | "withdraw" | "mission";
  /** Best first; more than one only when there is a real choice. Empty for Withdraw and air missions. */
  readonly routes: readonly RouteChoice[];
  readonly availability: Availability;
}

/** What `targetsFor` is asked about. */
export type TargetRequest =
  | { readonly kind: "move" | "withdraw"; readonly from: TerritoryId; readonly unitIds: readonly UnitId[] }
  | { readonly kind: "fly"; readonly unitId: UnitId; readonly mission: AirMission["kind"] };

/** Target first: units of one territory that can reach the target together this turn. */
export interface ForceOffer {
  readonly from: TerritoryId;
  readonly unitIds: readonly UnitId[];
  readonly routes: readonly RouteChoice[];
  readonly availability: Availability;
}

/** One estimate for everything sent to a place, naming what it counts. */
export interface Operation {
  readonly target: TerritoryId;
  /** Every unit counted: ordered there already, or in `extra`. */
  readonly unitIds: readonly UnitId[];
  /** The aircraft on Ground Support over the target. */
  readonly aircraftIds: readonly UnitId[];
  /** The battle, or a move that meets none (a reinforcement, or unopposed). */
  readonly estimate: AttackEstimate;
}

export interface RecruitChoice {
  readonly unitTypeId: UnitTypeId;
  readonly availability: Availability;
}

export interface BuildChoice {
  readonly subTerritoryId: SubTerritoryId;
  readonly project: BuildProject;
  readonly availability: Availability;
  /** The turn at whose end it would stand, behind everything queued in the district before it, if the queue is never paused. */
  readonly finishesOnTurn: number;
}
