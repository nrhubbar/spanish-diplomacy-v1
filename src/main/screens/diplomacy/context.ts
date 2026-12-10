import { createContext, useContext, useEffect, useRef } from "react";
import type { ActorKind, FactionId, GameState, Scenario } from "../../engine/types";
import type { TurnSeen } from "../../game/types";
import type { PlanEntry } from "../../state/planning";

/** What every part of the Diplomacy screen reads: the game as this side sees it, and whether treaties can be sent now. */
export interface DiplomacyContext {
  /** Treaties are sent while this side's turn is planned and its orders are not yet sent. */
  readonly act: boolean;
  readonly assignments: Readonly<Record<FactionId, ActorKind>>;
  /** The game's id, to keep what the player has read of each conversation on this device per game. */
  readonly gameId?: string;
  /** The turns the viewer has been told about, for the lines a conversation shows of what was said and not held to. */
  readonly history?: readonly TurnSeen[];
  /** Sides whose turn is over, and who are people: they can no longer be asked. */
  readonly committed: ReadonlySet<FactionId>;
  /** The plan's entries, for the orders a demand attaches. */
  readonly plan: readonly PlanEntry[];
  readonly scenario: Scenario;
  readonly state: GameState;
  readonly viewer: FactionId;
}

const Context = createContext<DiplomacyContext | undefined>(undefined);
export const DiplomacyProvider = Context.Provider;

export function useDiplomacy(): DiplomacyContext {
  const found = useContext(Context);
  if (found === undefined) throw new Error("The Diplomacy screen is missing its context.");
  return found;
}

/** Puts the keyboard on a view's heading when it opens, so a screen reader starts at the top of what changed. */
export function useHeadingFocus<Element extends HTMLElement>(): React.RefObject<Element | null> {
  const ref = useRef<Element>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: false });
  }, []);
  return ref;
}
