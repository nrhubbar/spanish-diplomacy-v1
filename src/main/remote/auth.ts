/**
 * Who the player is, as the API wants to hear it. Two implementations: Cognito's Hosted UI
 * (`cognito.ts`) and a dev sign-in for the local API only (`devAuth.ts`, never in a production build).
 */

export type AuthState = { readonly kind: "signed-in"; readonly name?: string } | { readonly kind: "signed-out" };

export interface AuthPort {
  /** Handles the return from the sign-in page (the `?code=` in the address). True if it was one and the player is now signed in. */
  readonly complete: (address: string) => Promise<boolean>;
  /** The server turned the token down: the player is signed out. */
  readonly expire: () => void;
  /** The `Authorization` header value, refreshed silently when it is about to run out; undefined when signed out. */
  readonly header: () => Promise<string | undefined>;
  /** Forces one token refresh (the server said 401). True if there is a fresh token. Absent: nothing to refresh. */
  readonly renew?: () => Promise<boolean>;
  /** Picks up an earlier session (the refresh token in storage), if there is one. */
  readonly restore: () => Promise<void>;
  /** Starts signing in: the Hosted UI leaves the page; the dev sign-in takes a name. */
  readonly signIn: (name?: string) => Promise<void>;
  readonly signOut: () => void;
  readonly state: () => AuthState;
  readonly subscribe: (listener: (state: AuthState) => void) => () => void;
}

/** The change-notifying cell both implementations share. */
export function authState(): {
  readonly get: () => AuthState;
  readonly set: (next: AuthState) => void;
  readonly subscribe: AuthPort["subscribe"];
} {
  let state: AuthState = { kind: "signed-out" };
  const listeners = new Set<(state: AuthState) => void>();
  return {
    get: () => state,
    set: (next) => {
      if (JSON.stringify(next) === JSON.stringify(state)) return;
      state = next;
      for (const listener of [...listeners]) listener(state);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

/** What the socket sends in place of a header: the header's value without its scheme. */
export const socketToken = (header: string): string => header.replace(/^(Bearer|Dev) /u, "");
