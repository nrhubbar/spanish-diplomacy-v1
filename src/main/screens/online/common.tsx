import { type JSX, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { OnlineRefusal, OnlineResult } from "../../game/client";
import { hostRefusalText } from "../../presentation/hostRefusals";
import "../../i18n/en/online";
import { t } from "../../i18n";
import { useT } from "../../i18n/useT";

/** What a refusal says, in plain words, never its code. */
export function refusalWords(refusal: OnlineRefusal): string {
  return hostRefusalText({ ...refusal, online: true }) ?? t("online.fallback");
}

/** A screen's heading takes the focus when the screen appears, so a screen reader starts at its name. */
export function useHeadingFocus(): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return heading;
}

export interface Doing {
  /** What is being done, in a few words, while it is. */
  readonly busy: string | undefined;
  readonly clear: () => void;
  /** Why the last thing failed, in a sentence. */
  readonly problem: string | undefined;
  /** Runs a call, saying what it is doing; its value when it worked, else the refusal is worded in place. */
  readonly run: <Value>(label: string, call: () => Promise<OnlineResult<Value>>) => Promise<Value | undefined>;
}

/** The busy and failed states of the calls one screen makes, one at a time. */
export function useDoing(): Doing {
  const [busy, setBusy] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);
  const run = useCallback(async <Value,>(label: string, call: () => Promise<OnlineResult<Value>>): Promise<Value | undefined> => {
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
  }, []);
  const clear = useCallback(() => { setProblem(undefined); }, []);
  return { busy, clear, problem, run };
}

/** In place, what is happening or what went wrong; a screen reader hears each as it appears. */
export function Progress({ busy, onRetry, problem }: { readonly busy?: string | undefined; readonly onRetry?: (() => void) | undefined; readonly problem?: string | undefined }): JSX.Element | null {
  const words = useT();
  if (busy !== undefined) return <p aria-busy="true" className="online-progress" role="status">{busy}{"…"}</p>;
  if (problem === undefined) return null;
  return (
    <div className="inline-feedback online-problem" role="alert">
      <p>{problem}</p>
      {onRetry === undefined ? null : <button className="secondary-button" onClick={onRetry} type="button">{words("online.tryAgain")}</button>}
    </div>
  );
}
