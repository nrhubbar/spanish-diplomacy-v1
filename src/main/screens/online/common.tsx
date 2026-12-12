import { type JSX, type RefObject, useEffect, useRef } from "react";
import type { OnlineRefusal } from "../../game/client";
import { hostRefusalText } from "../../presentation/words/hostRefusals";
import "../../i18n/en/online";
import { t } from "../../i18n";
import { useT } from "../../i18n/useT";
import { LoadingText } from "../../components/LoadingText";
import { LucideIcon } from "../../components/icons/lucide";

/** What a refusal says, in plain words, never its code. */
export function refusalWords(refusal: OnlineRefusal): string {
  return hostRefusalText({ ...refusal, online: true }) ?? t("online.fallback");
}

/** A screen's heading takes the focus when the screen appears, so a screen reader starts at its name. */
export function useHeadingFocus(): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return heading;
}

/** In place, what is happening or what went wrong; a screen reader hears each as it appears. */
export function Progress({
  busy,
  onRetry,
  problem
}: {
  readonly busy?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly problem?: string | undefined;
}): JSX.Element | null {
  const words = useT();
  if (busy !== undefined)
    return (
      <p aria-busy="true" className="online-progress" role="status">
        <LoadingText text={busy} />
      </p>
    );
  if (problem === undefined) return null;
  return (
    <div className="inline-feedback online-problem" role="alert">
      <p>{problem}</p>
      {onRetry === undefined ? null : (
        <button className="secondary-button with-icon" onClick={onRetry} type="button">
          <LucideIcon name="rotate-ccw" />
          {words("online.tryAgain")}
        </button>
      )}
    </div>
  );
}
