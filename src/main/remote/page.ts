/**
 * What the page tells the client: the player came back, went away, or got their connection back.
 * A port, so tests drive it by hand; `browserPage` is the real one (and does nothing without a page).
 */
export interface Page {
  readonly onHidden: (run: () => void) => () => void;
  readonly onOnline: (run: () => void) => () => void;
  readonly onVisible: (run: () => void) => () => void;
  readonly visible: () => boolean;
}

export const browserPage = (): Page => {
  const listen = (target: EventTarget | undefined, event: string, run: () => void): (() => void) => {
    target?.addEventListener(event, run);
    return () => {
      target?.removeEventListener(event, run);
    };
  };
  const doc = typeof document === "undefined" ? undefined : document;
  const win = typeof window === "undefined" ? undefined : window;
  const stop =
    (...undo: (() => void)[]) =>
    () => {
      for (const run of undo) run();
    };
  return {
    // The page may be going for good (`pagehide`) or only out of sight: either way, what is unsaved goes now.
    onHidden: (run) =>
      stop(
        listen(doc, "visibilitychange", () => {
          if (doc?.visibilityState === "hidden") run();
        }),
        listen(win, "pagehide", run)
      ),
    onOnline: (run) => listen(win, "online", run),
    onVisible: (run) =>
      listen(doc, "visibilitychange", () => {
        if (doc?.visibilityState !== "hidden") run();
      }),
    visible: () => doc?.visibilityState !== "hidden"
  };
};
