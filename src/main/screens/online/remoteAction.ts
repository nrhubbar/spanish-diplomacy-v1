import { useCallback, useEffect, useRef, useState } from "react";
import type { OnlineGame, OnlineResult } from "../../game/client";
import "../../i18n/en/online";
import { refusalWords } from "./common";
import { useOnline } from "./OnlineContext";

/**
 * The calls one screen makes to the online service, one at a time: what is being done while it is,
 * and why the last one failed, both for `<Progress>` to say in place.
 *
 *   const acting = useRemoteAction();
 *   <Progress busy={acting.busy} problem={acting.problem} onRetry={retry} />
 *   void acting.run(t("online.join.asking"), () => remote.client.online.requestSeat(...)).then(...)
 *   void acting.change(t("online.lobby.starting"), () => remote.client.online.start(gameId))
 *
 * A screen that has gone when the answer comes says nothing of it.
 */
export interface RemoteAction {
  /** What is being done, in a few words, while it is. */
  readonly busy: string | undefined;
  /** Forget the last failure (a field was changed, a retry is on its way). */
  readonly clear: () => void;
  /** Why the last call failed, in a sentence. */
  readonly problem: string | undefined;
  /** Runs a call: its value when it worked, else `undefined` and the refusal worded in `problem`. */
  readonly run: <Value>(label: string, call: () => Promise<OnlineResult<Value>>) => Promise<Value | undefined>;
  /** Runs a call that changes the game (a seat, a start), and tells the online layer the game it returns. */
  readonly change: (label: string, call: () => Promise<OnlineResult<OnlineGame>>) => Promise<OnlineGame | undefined>;
}

export function useRemoteAction(): RemoteAction {
  const { report } = useOnline();
  const [busy, setBusy] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const run = useCallback(
    async <Value>(label: string, call: () => Promise<OnlineResult<Value>>): Promise<Value | undefined> => {
      setBusy(label);
      setProblem(undefined);
      let answer: OnlineResult<Value>;
      try {
        answer = await call();
      } catch {
        answer = { ok: false, refusal: { code: "internal" } };
      }
      if (!here.current) return answer.ok ? answer.value : undefined;
      setBusy(undefined);
      if (answer.ok) return answer.value;
      setProblem(refusalWords(answer.refusal));
      return undefined;
    },
    []
  );
  const change = useCallback(
    async (label: string, call: () => Promise<OnlineResult<OnlineGame>>): Promise<OnlineGame | undefined> => {
      const game = await run(label, call);
      if (game !== undefined) report(game);
      return game;
    },
    [report, run]
  );
  const clear = useCallback(() => {
    setProblem(undefined);
  }, []);
  return { busy, change, clear, problem, run };
}
