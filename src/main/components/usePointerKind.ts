import { useSyncExternalStore } from "react";

const query = "(pointer: coarse)";

/** A browser without media queries (a test's) has a mouse. */
const media = (): MediaQueryList | undefined =>
  typeof window.matchMedia === "function" ? window.matchMedia(query) : undefined;

function subscribe(notify: () => void): () => void {
  const list = media();
  list?.addEventListener("change", notify);
  return () => {
    list?.removeEventListener("change", notify);
  };
}

/** Whether this device is held (a touch screen) or has a mouse: it picks the Local button's icon. */
export function usePointerKind(): "mouse" | "touch" {
  return useSyncExternalStore(
    subscribe,
    () => (media()?.matches === true ? "touch" : "mouse"),
    () => "mouse"
  );
}
