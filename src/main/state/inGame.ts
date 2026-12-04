import type { Assignments, InGameSession, Session } from "./session";

// Apart from `session.ts` (which re-exports these) so the first load can ask them without the draft's engine code.
export function isInGame(session: Session): session is InGameSession {
  return session.phase !== "idle" && session.phase !== "setup";
}

export function localPlayerCount(assignments: Assignments): number {
  return Object.values(assignments).filter((kind) => kind === "local-human").length;
}
