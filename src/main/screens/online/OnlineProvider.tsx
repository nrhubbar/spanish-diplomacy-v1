import { type JSX, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameClient, OnlineGame } from "../../game/client";
import type { Remote } from "../../remote";
import { siteValue } from "../../siteConfig";
import { type OnlineAccess, OnlineContext } from "./OnlineContext";

/** True where the site has an online address (from the build or the stage's /config.json, read without loading anything). */
export const onlineConfigured = (): boolean => siteValue("VITE_API_URL") !== "";

const loadBrowserRemote = async (): Promise<Remote | undefined> => (await import("../../remote")).loadRemote();

export interface OnlineProviderProps {
  readonly children: ReactNode;
  readonly configured?: boolean;
  readonly load?: () => Promise<Remote | undefined>;
  /** Points the store at a client; undefined, back at the in-process host. */
  readonly switchClient: (client: GameClient | undefined) => void;
}

export function OnlineProvider({
  children,
  configured = onlineConfigured(),
  load = loadBrowserRemote,
  switchClient
}: OnlineProviderProps): JSX.Element {
  const [attached, setAttached] = useState<Remote | undefined>(undefined);
  const [game, setGame] = useState<OnlineGame | undefined>(undefined);
  const stop = useRef<(() => void) | undefined>(undefined);
  const current = useRef<Remote | undefined>(undefined);

  const attach = useCallback(
    (remote: Remote): void => {
      if (current.current === remote) return;
      stop.current?.();
      current.current = remote;
      switchClient(remote.client);
      stop.current = remote.client.online.subscribeGame(setGame);
      setAttached(remote);
    },
    [switchClient]
  );
  const release = useCallback((): void => {
    const remote = current.current;
    if (remote === undefined) return;
    stop.current?.();
    stop.current = undefined;
    current.current = undefined;
    remote.client.online.close();
    switchClient(undefined);
    setAttached(undefined);
    setGame(undefined);
  }, [switchClient]);
  useEffect(
    () => () => {
      stop.current?.();
    },
    []
  );

  const value = useMemo<OnlineAccess>(
    () => ({
      attach,
      attached: attached !== undefined,
      configured,
      game,
      load,
      release,
      remote: attached,
      report: setGame
    }),
    [attach, attached, configured, game, load, release]
  );
  return <OnlineContext value={value}>{children}</OnlineContext>;
}
