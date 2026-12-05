import { useSyncExternalStore } from "react";
import type { AuthPort, AuthState } from "./auth";

/** The signed-in state of an `AuthPort`, for a component: re-renders when it changes. */
export function useAuthState(auth: AuthPort): AuthState {
  return useSyncExternalStore(auth.subscribe, auth.state);
}
