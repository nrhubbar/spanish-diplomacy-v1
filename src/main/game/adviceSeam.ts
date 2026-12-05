import type { DraftBody, FactionId } from "../engine/types";
import type { Advice } from "./advice";

/**
 * The door from a screen to the host's "what would each computer say?". The local host (in this
 * process) gives it its `advise` when the game loads; an online game has none until the server
 * has its own action, and asking then is refused. A client never works the answer out itself: a
 * computer's verdict rests on its own view, which only the host holds. Type-only imports: this
 * is in no first-load chunk.
 */
type Ask = (asker: FactionId, body: DraftBody) => Advice;

let ask: Ask | undefined;

export function provideAdvice(next: Ask | undefined): void {
  ask = next;
}

export function askAdvice(asker: FactionId, body: DraftBody): Advice {
  return ask === undefined ? { ok: false, refusal: { code: "not-your-seat" } } : ask(asker, body);
}
