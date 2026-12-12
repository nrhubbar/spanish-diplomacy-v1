import { Component, type ComponentType, type JSX, lazy, type ReactNode, useState } from "react";
import { gameReady, loadGame, needsReload, noteChunkFailure } from "../runtime/seam";
import "../i18n/en/home";
import { useT } from "../i18n/useT";
import { LoadingText } from "./LoadingText";
import { LucideIcon } from "./icons/lucide";

/** Try again, and Reload when trying has failed twice. The same two buttons on the Start screen and on a route. */
function FailureActions({ onRetry, reload }: { readonly onRetry: () => void; readonly reload: boolean }): JSX.Element {
  const t = useT();
  return (
    <div className="screen-actions">
      <button className="with-icon" onClick={onRetry} type="button">
        <LucideIcon name="rotate-ccw" />
        {t("home.loading.retry")}
      </button>
      {reload ? (
        <button
          className="secondary-button with-icon"
          onClick={() => {
            window.location.reload();
          }}
          type="button"
        >
          <LucideIcon name="rotate-cw" />
          {t("home.loading.reload")}
        </button>
      ) : null}
    </div>
  );
}

/**
 * The note while the game loads for the player's tap, and when it could not be fetched (offline
 * before the worker has cached it). It sits in the card's flow, after the buttons, with room for
 * one line kept free so the words appearing move nothing; the live region is always there, so
 * they are announced politely.
 */
export function GameLoadNote({
  failed,
  loading,
  onRetry,
  reload
}: {
  readonly failed: boolean;
  readonly loading: boolean;
  readonly onRetry: () => void;
  readonly reload: boolean;
}): JSX.Element {
  const t = useT();
  return (
    <div className="game-load-note">
      <p aria-live="polite" role="status">
        {loading ? <LoadingText text={t("home.loading.board")} /> : null}
        {failed ? t("home.loading.failed") : null}
      </p>
      {failed ? <FailureActions onRetry={onRetry} reload={reload} /> : null}
    </div>
  );
}

/** A screen's place while the game loads behind a route (a link into a game, online play). */
export function GameLoadingScreen(): JSX.Element {
  const t = useT();
  return (
    <main aria-busy="true" className="screen card-screen">
      <p className="screen-copy" role="status">
        <LoadingText text={t("home.loading.board")} />
      </p>
    </main>
  );
}

/** The game could not be fetched when a route needed it. Only `gated` raises it, so a screen's own error still reaches the error screen. */
class GameLoadError extends Error {}

/** A route's place when the game could not be fetched (offline before the worker cached it): the same calm words, with Retry. */
function GameLoadFailedScreen({ onRetry }: { readonly onRetry: () => void }): JSX.Element {
  const t = useT();
  return (
    <main className="screen card-screen">
      <p className="screen-copy" role="status">
        {t("home.loading.failed")}
      </p>
      <FailureActions onRetry={onRetry} reload={needsReload()} />
    </main>
  );
}

interface BoundaryProps {
  readonly children: ReactNode;
  readonly onRetry: () => void;
  readonly quiet: boolean;
}

/**
 * Catches `GameLoadError` for one `gated` screen and shows the failure (or nothing, when `quiet`).
 * Made per screen so that, the moment it has caught one, `onFailure` can ready a fresh lazy for the
 * next visit: a rejected one stays rejected, and the failure must not be remembered past the visit.
 */
function boundaryFor(onFailure: () => void): ComponentType<BoundaryProps> {
  return class GameLoadBoundary extends Component<BoundaryProps, { readonly error?: unknown }> {
    override state: { readonly error?: unknown } = {};
    static getDerivedStateFromError(error: unknown): { readonly error: unknown } {
      if (error instanceof GameLoadError) onFailure();
      return { error };
    }
    override render(): ReactNode {
      const { error } = this.state;
      if (error === undefined) return this.props.children;
      // Any other error is the screen's own: it goes on to the error screen.
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- rethrown as it came
      if (!(error instanceof GameLoadError)) throw error;
      // A part of a screen (Settings' sources) says nothing: the page is whole without it.
      return this.props.quiet ? null : <GameLoadFailedScreen onRetry={this.props.onRetry} />;
    }
  };
}

/**
 * A screen of the game for a route: it waits for the game to load, and when the game or the
 * screen's own chunk cannot be fetched shows the failure with Retry (which tries both again)
 * instead of the error screen. Wrap it in a `Suspense` as for any lazy screen.
 */
export function gated<Props extends object>(
  screen: () => Promise<{ readonly default: ComponentType<Props> }>,
  { quiet = false }: { readonly quiet?: boolean } = {}
): ComponentType<Props> {
  // Held here, not in a component: one that suspends on its first render is thrown away and made again.
  const make = (): ComponentType<Props> =>
    lazy(async () => {
      try {
        await loadGame();
      } catch (error) {
        // The seam has counted this one.
        throw new GameLoadError("The game could not be loaded.", { cause: error });
      }
      try {
        const loaded = await screen();
        resolved = true;
        return loaded;
      } catch (error) {
        noteChunkFailure();
        throw new GameLoadError("The game could not be loaded.", { cause: error });
      }
    });
  let resolved = false;
  let Inner = make();
  // Later than React's own second pass over a failed render, which would otherwise take the fresh one and fail again.
  const Boundary = boundaryFor(() => {
    setTimeout(() => {
      Inner = make();
      resolved = false;
    }, 0);
  });
  return function Gated(props: Props): JSX.Element {
    const [attempt, setAttempt] = useState(0);
    // A screen that resolved for another store's game is not this one's: wait for the game again.
    if (resolved && !gameReady()) {
      resolved = false;
      Inner = make();
    }
    return (
      <Boundary
        key={attempt}
        onRetry={() => {
          setAttempt((last) => last + 1);
        }}
        quiet={quiet}
      >
        <Inner {...props} />
      </Boundary>
    );
  };
}
