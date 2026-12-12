import type { FactionId } from "../../../engine/types";

/** The parts of an online game the names read (`OnlineGame` has them). */
interface Named {
  readonly seats: readonly {
    readonly factionId: FactionId;
    readonly holder: "COMPUTER" | "OPEN" | "PERSON";
    readonly name?: string | undefined;
  }[];
}

/** What to call whoever plays a faction: a person's chosen name, a computer, or nothing known (a person without a name, no online game). */
export type Player =
  { readonly kind: "computer" } | { readonly kind: "person"; readonly name: string } | { readonly kind: "unknown" };

export function playerOf(game: Named | undefined, factionId: FactionId): Player {
  const seat = game?.seats.find((candidate) => candidate.factionId === factionId);
  if (seat === undefined) return { kind: "unknown" };
  if (seat.holder === "COMPUTER") return { kind: "computer" };
  return seat.holder === "PERSON" && seat.name !== undefined
    ? { kind: "person", name: seat.name }
    : { kind: "unknown" };
}
