import { useSyncExternalStore } from "react";
import { currentInstallState, subscribeInstall } from "./installStore";
import type { InstallState } from "./installState";

/** The Install button's state, following the browser's events. */
export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribeInstall, currentInstallState, () => "unavailable");
}
