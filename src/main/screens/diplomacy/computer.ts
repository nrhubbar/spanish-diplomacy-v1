import type { DraftBody, Edit, Suggestion } from "../../engine/types";
import { type Advice, type AskerAdvice } from "../../game/advice";
import { askAdvice } from "../../game/adviceSeam";

/**
 * The one place the Diplomacy screens meet the computer players' answers. The answer is the
 * host's (`LocalHost.advise`, through `game/adviceSeam.ts`): each computer worked out from its OWN
 * view, with no number, only the public reasons marked for or against, and what would change it.
 * The screen never scores anything itself and never asks about a person.
 */
export type { Advice, AskerAdvice };

/** A change the host suggests: the same shape as the AI's, without the score it keeps to itself. */
export type Fix = Omit<Suggestion, "score">;

export const advise = askAdvice;

/** The draft with a suggested change made: the AI's own `applyEdit`, which a screen may not import (a test holds them equal). */
export function applyFix(body: DraftBody, edit: Edit): DraftBody {
  switch (edit.kind) {
    case "add":
      return { ...body, clauses: [...body.clauses, edit.clause] };
    case "raise":
      return { ...body, clauses: body.clauses.map((clause, index) => (index === edit.index ? edit.clause : clause)) };
    case "drop":
      return { ...body, clauses: body.clauses.filter((_, index) => index !== edit.index) };
    case "lifetime":
      return { ...body, lifetime: edit.lifetime };
  }
}
