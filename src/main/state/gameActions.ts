import { createAction } from "@reduxjs/toolkit";
import type { ActionKind, TargetRef } from "../engine/actions";
import type {
  ActorKind,
  BuildOrder,
  ChatIntent,
  DraftBody,
  FactionId,
  Mark,
  ManifestOrder,
  ReportReason,
  ScenarioId,
  TerritoryId,
  UnitId,
  UnitTypeId
} from "../engine/types";
import type { GameId, GameRefusal, PlayerView } from "../game/types";
import type { OnlineRefusal } from "../game/client";
import type { PlanKey, Subject } from "./planning";
import type { DropUndo } from "./planning/dropUndo";
import type { Draft } from "./planning/plan";

/**
 * The game's actions, kept apart from the reducer that answers them (`gameSlice.ts`). The first
 * screens and the shell's slices dispatch and match these before the game has loaded (they import
 * the engine for types only), so they are in the first load; the reducer and everything it needs
 * come with the game's chunk (`runtime/install.ts`). Some actions change no state of their own:
 * `commands.ts` turns them, like most of the others, into commands to the game's host.
 */
export const openSetup = createAction("game/openSetup");
export const chooseScenario = createAction<ScenarioId>("game/chooseScenario");
export const setActorKind = createAction<{ readonly factionId: FactionId; readonly kind: ActorKind }>(
  "game/setActorKind"
);
export const returnHome = createAction("game/returnHome");
/** Online: the game of this lobby is about to send its views; the session leaves the start screen when the first arrives. */
export const joinOnlineGame = createAction<GameId>("game/joinOnlineGame");
/** Leave the game for the start screen, or for online play's list of games (`to: "online"`); the guard routes there. */
export const exitGame = createAction<{ readonly to: "online" } | undefined>("game/exitGame");
/** Asks the host for a game, on a fresh random seed (`commands.ts`). */
export const startGame = createAction("game/startGame");
/** A view from the game's host. */
export const viewReceived = createAction<PlayerView>("game/viewReceived");
/** The host refused a command, and why. */
export const commandRefused = createAction<{
  readonly refusal: GameRefusal | OnlineRefusal;
  readonly turnNumber?: number;
}>("game/commandRefused");
/** The handoff screen's Begin: the next player opens their seat's view (`commands.ts`). */
export const beginPlanning = createAction("game/beginPlanning");
/** A tap on the map. It opens the place's card, or picks a target or a force of the open list (`tapTerritory`). */
export const clickMapTerritory = createAction<TerritoryId>("game/clickMapTerritory");
/** Opens a place's card, or an aircraft's or general's from it; undefined closes it. */
export const openSubject = createAction<Subject | undefined>("game/openSubject");
/** Choose units: a unit of the place, or of a force while Invade or Reinforce is open. */
export const toggleUnitChoice = createAction<UnitId>("game/toggleUnitChoice");
/** Tick all (true) or untick all (false) of the open place's units. */
export const chooseAllUnitChoices = createAction<boolean>("game/chooseAllUnitChoices");
/** Starts an action from the open card. */
export const proposeAction = createAction<ActionKind>("game/proposeAction");
/** A row of a target list: the order is given at once, by the route chosen (`routeIndex`) or the best. */
export const chooseProposalTarget = createAction(
  "game/chooseProposalTarget",
  (target: TargetRef, routeIndex?: number) => ({
    payload: { routeIndex, target }
  })
);
/** Change route. */
export const chooseProposalRoute = createAction<number>("game/chooseProposalRoute");
/** Add or Remove a force of Invade or Reinforce, by where it stands. */
export const toggleProposalForce = createAction<TerritoryId>("game/toggleProposalForce");
/** Give the order. */
export const giveProposal = createAction("game/giveProposal");
/** Back one step of the open proposal; from its first step, back to the card. */
export const cancelProposal = createAction("game/cancelProposal");
/** Change order: these units' orders are taken back and they are ticked for another. */
export const takeBackUnitOrders = createAction<readonly UnitId[]>("game/takeBackUnitOrders");
/** Dig in, one tap, for these units of the open place. No order is recorded. */
export const digInUnits = createAction<{ readonly unitIds: readonly UnitId[] }>("game/digInUnits");
/** Replenish, one tap, for the open place's units. */
export const replenishUnits = createAction("game/replenishUnits");
/** Remove. Takes orders of any kind out of the plan by their keys; the one way to cancel an order. */
export const removeFromPlan = createAction<readonly PlanKey[]>("game/removeFromPlan");
/** Undo after a drop, while the plan still holds what it gave (`planning/dropUndo`). */
export const undoDrop = createAction<DropUndo>("game/undoDrop");
/** A drop that could not be given whole puts the draft back as it was. */
export const restoreDraft = createAction<Draft>("game/restoreDraft");
/** Send orders, the last button of the Orders list. */
export const endTurn = createAction("game/endTurn");
/** Online: takes the sent orders back, so they can be changed and sent again (the host refuses it once the turn is played). */
export const reopenOrders = createAction("game/reopenOrders");
/** How many units of a type the draft recruits at a territory. */
export const changeRecruitQuantity = createAction<{
  readonly quantity: number;
  readonly territoryId: TerritoryId;
  readonly unitTypeId: UnitTypeId;
}>("game/changeRecruitQuantity");
export const startNextTurn = createAction("game/startNextTurn");
/** Plan a Build order for this turn. */
export const queueBuildOrder = createAction<BuildOrder>("game/queueBuildOrder");
/** Manifesting: plan an item for a slot this turn. Taking it back is `removeFromPlan` with the key `manifest:<slot>`. */
export const queueManifestOrder = createAction<ManifestOrder>("game/queueManifestOrder");

/**
 * Treaties: what the Diplomacy screen asks of the host. A treaty edits the board at once and is not
 * an order, so it is sent as it is given (`commands.ts` adds the seat and the turn).
 */
export type TreatyCommand =
  | { readonly body: DraftBody; readonly draftId?: string; readonly kind: "draft-treaty"; readonly revision?: number }
  | { readonly draftId: string; readonly kind: "mark-treaty"; readonly mark: Mark; readonly revision: number }
  | { readonly draftId: string; readonly kind: "abandon-treaty" }
  | {
      readonly agreementId: string;
      readonly how: "notice" | "now";
      readonly kind: "end-agreement";
      readonly undo?: true;
    }
  | { readonly against: FactionId; readonly drop?: true; readonly kind: "war-case"; readonly undo?: true };
export const sendTreatyCommand = createAction<TreatyCommand>("game/sendTreatyCommand");

/** Talk: what the chat screens ask of the host (`commands.ts` adds the seat and the turn). Talk never changes the game. */
export type ChatSend =
  | { readonly channel: string; readonly kind: "chat-say"; readonly text: string; readonly to?: FactionId }
  | {
      readonly channel: string;
      readonly intent: ChatIntent;
      readonly kind: "chat-ask";
      readonly subject?: FactionId;
      readonly to?: FactionId;
    }
  | { readonly kind: "chat-open-group"; readonly members: readonly FactionId[] }
  | { readonly kind: "chat-mute"; readonly target: FactionId; readonly undo?: true }
  | { readonly channel: string; readonly id: string; readonly kind: "chat-report"; readonly reason: ReportReason };
export const sendChatCommand = createAction<ChatSend>("game/sendChatCommand");
/** The breach warning: give the held order anyway, or leave it unplanned. */
export const confirmBreach = createAction("game/confirmBreach");
export const dismissBreach = createAction("game/dismissBreach");
