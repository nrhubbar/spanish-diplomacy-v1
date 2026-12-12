import { type JSX, useEffect, useState } from "react";
import "../i18n/en/onlineMore";
import "../i18n/en/pwa";
import { useT } from "../i18n/useT";
import type { PushHost, PushSender, PushState } from "./push";

type Loaded = typeof import("./push");

export interface PushButtonProps {
  /** Tests pass a fake browser; the app uses the real one. */
  readonly host?: PushHost;
  /** Test only: the deploy's public key. */
  readonly publicKey?: string;
  /** The remote client's two calls (CreatePushSubscription, DeletePushSubscription). */
  readonly sender: PushSender;
  readonly variant?: "row" | "start";
  /** Menu: where a player may expect notifications, a browser without them says so, quietly. */
  readonly saysIfUnavailable?: boolean;
}

/**
 * The notifications button, for an online game's screens ONLY (the lobby card places it; a local
 * game never renders it). It reads the device's state when it appears and asks for nothing: the
 * browser's permission prompt comes only from the player's tap on "Turn notifications on". The
 * push code loads on demand, so the first load carries none of it. Where push can't work it says
 * nothing, except on iPhone (add to Home Screen first) and where the player has blocked it.
 */
export function PushButton({
  host,
  publicKey,
  saysIfUnavailable = false,
  sender,
  variant = "row"
}: PushButtonProps): JSX.Element | null {
  const t = useT();
  const [push, setPush] = useState<Loaded>();
  const [state, setState] = useState<PushState>("unsupported");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void import("./push").then(async (loaded) => {
      const where = host ?? loaded.browserPushHost();
      const here = await loaded.pushState(where, publicKey);
      if (live) {
        setPush(loaded);
        setState(here);
      }
    });
    return () => {
      live = false;
    };
  }, [host, publicKey]);
  if (push === undefined) return null;
  if (state === "unsupported")
    return saysIfUnavailable ? <p className="push-note">{t("onlineMore.push.unavailable")}</p> : null;
  const where = host ?? push.browserPushHost();
  if (state === "install-first") return <p className="push-note">{t("pwa.push.install")}</p>;
  if (state === "denied") return <p className="push-note">{t("pwa.push.denied")}</p>;
  const press = async (): Promise<void> => {
    setBusy(true);
    setFailed(false);
    if (state === "subscribed") {
      if (await push.disablePush(where, sender)) setState("granted");
      else setFailed(true);
    } else {
      const result = await push.enablePush(where, sender, publicKey);
      if (result.ok) setState("subscribed");
      else if (result.reason === "denied") setState("denied");
      else if (result.reason === "install-first") setState("install-first");
      else if (result.reason === "failed") setFailed(true);
    }
    setBusy(false);
  };
  return (
    <>
      <button
        aria-label={t(state === "subscribed" ? "pwa.push.disableLong" : "pwa.push.enableLong")}
        className={variant === "row" ? "action-row" : "secondary-button with-icon"}
        disabled={busy}
        onClick={() => {
          void press();
        }}
        type="button"
      >
        <svg aria-hidden="true" className="shell-icon" focusable="false" viewBox="0 0 24 24">
          <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />
        </svg>
        <span className={variant === "row" ? "action-label" : undefined}>
          {t(state === "subscribed" ? "pwa.push.disable" : "pwa.push.enable")}
        </span>
      </button>
      {failed ? (
        <p className="push-note" role="alert">
          {t("pwa.push.failed")}
        </p>
      ) : null}
    </>
  );
}
