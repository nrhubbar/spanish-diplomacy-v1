import type { DiplomacyRefusal } from "../../engine/types";
import { commandRefused } from "../../state/gameActions";
import { notificationMiddleware } from "../../state/notificationMiddleware";
import { useSyncExternalStore } from "react";

/**
 * What the host last turned down of a treaty command, for the screen that sent it to say in
 * place. The host answers a refused command with `commandRefused`; a treaty refusal (`bad-treaty`)
 * is kept here, a stale-draft one in its own words, and anything else (an ended turn, a network
 * that is not there) as a plain "no". Cleared when the player does anything else.
 */
export type Refused =
  | { readonly kind: "treaty"; readonly refusal: DiplomacyRefusal }
  | { readonly kind: "other"; readonly code: string };

let last: Refused | undefined;
const listeners = new Set<() => void>();
let listening = false;

function set(next: Refused | undefined): void {
  last = next;
  listeners.forEach((listener) => { listener(); });
}

/** Starts listening once, the first time the tab loads; the store's own middleware hears every refusal. */
export function listenForTreatyRefusals(): void {
  if (listening) return;
  listening = true;
  notificationMiddleware.startListening({
    actionCreator: commandRefused,
    effect: ({ payload }) => {
      const { refusal } = payload;
      // Talk is refused in its own words (`chat/talk.ts`), never as a treaty the host would not take.
      if (refusal.code === "bad-chat") return;
      set(refusal.code === "bad-treaty" && "refusal" in refusal ? { kind: "treaty", refusal: (refusal as { readonly refusal: DiplomacyRefusal }).refusal } : { code: refusal.code, kind: "other" });
    }
  });
}

export function useTreatyRefusal(): Refused | undefined {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => last, () => undefined);
}

export const clearTreatyRefusal = (): void => { if (last !== undefined) set(undefined); };
