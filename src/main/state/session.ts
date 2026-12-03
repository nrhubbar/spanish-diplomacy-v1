import type { GameView, TurnReport } from "../game/types";
import type { ActorKind, FactionId, MoveOrder, ScenarioId, WithdrawOrder } from "../engine/types";
import type { Feedback } from "../presentation/feedback";
import type { Draft } from "./planning/plan";

export type Assignments = Readonly<Record<FactionId, ActorKind>>;


/** The orders a player plans with a destination for armies: moves and withdrawals (C1). */
export type PlannedOrder = MoveOrder | WithdrawOrder;

/** Contract 2.1: the current local player's private working set, the plan apart from the cursor (`planning/plan.ts`). */
export type { Draft } from "./planning/plan";
export { emptyDraft } from "./planning/plan";
export type { OrderStage } from "./planning/cursor";

export type Session =
  | { readonly phase: "idle" }
  | {
      readonly assignments: Assignments;
      readonly feedback?: Feedback;
      readonly phase: "setup";
      readonly scenarioId: ScenarioId;
    }
  | {
      readonly factionId: FactionId;
      readonly fromFactionId?: FactionId;
      readonly game: GameView;
      readonly phase: "handoff";
    }
  | { readonly draft: Draft; readonly factionId: FactionId; readonly game: GameView; readonly phase: "planning" }
  | { readonly game: GameView; readonly phase: "resolution"; readonly result: TurnReport }
  | { readonly game: GameView; readonly phase: "game-over"; readonly result: TurnReport };

export type Phase = Session["phase"];
export type InGameSession = Exclude<Session, { readonly phase: "idle" | "setup" }>;

export function isInGame(session: Session): session is InGameSession {
  return session.phase !== "idle" && session.phase !== "setup";
}

export function localPlayerCount(assignments: Assignments): number {
  return Object.values(assignments).filter((kind) => kind === "local-human").length;
}
