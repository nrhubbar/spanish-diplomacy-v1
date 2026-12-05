import type { Capabilities, Credentials } from "./env";

/** What global setup hands to every test file (plain data: it crosses a process boundary). */
export interface Provided {
  readonly baseUrl: string;
  readonly capabilities: Capabilities;
  /** A second server whose clock runs 600 times faster (local only): its 10-minute timer is one second of turn. */
  readonly fastUrl?: string;
  /** Local only: a server whose StartSeat and StopSeat are held for a random moment (races go both ways). */
  readonly jitterUrl?: string;
  /** Local only: a server whose End Turn cannot resolve inline (only the sweep resolves). */
  readonly downUrl?: string;
  readonly kind: "dev" | "local";
  /** Dev only: how to get each person's token. */
  readonly people: readonly Credentials[];
  readonly cognito?: { readonly clientId: string; readonly region: string };
  readonly runId: string;
  readonly socketUrl?: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    target: Provided;
  }
}

/** How much faster the fast server's clock runs. A 10-minute timer lasts `600 / fastClockScale` seconds (turn 1 twice that). */
export const fastClockScale = 600;
/** How often the fast server sweeps for passed deadlines, ms. */
export const fastSweepMs = 2000;
