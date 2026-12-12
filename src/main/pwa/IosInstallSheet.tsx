import { type JSX, type SyntheticEvent, useEffect, useId, useRef } from "react";
import "../i18n/en/pwa";
import { useT } from "../i18n/useT";
import { iosDevice } from "./installState";

interface IosInstallSheetProps {
  readonly onClose: () => void;
  readonly open: boolean;
}

/**
 * The two steps for iPhone and iPad Safari, which has no install prompt. A native modal
 * `<dialog>` like Menu's: the title takes the focus on opening, Escape and Close hand it back to
 * the button that opened it, and Escape closes only this sheet, never the Menu it may sit in.
 */
export function IosInstallSheet({ onClose, open }: IosInstallSheetProps): JSX.Element {
  const t = useT();
  const device = iosDevice(window.navigator.userAgent, window.navigator.platform);
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
      titleRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      if (opener.current instanceof HTMLElement) opener.current.focus();
      opener.current = null;
    }
  }, [open]);

  const cancel = (event: SyntheticEvent): void => {
    event.preventDefault();
    onClose();
  };

  return (
    <dialog
      aria-labelledby={titleId}
      className="install-sheet"
      data-own-escape
      onCancel={cancel}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        cancel(event);
      }}
      ref={dialogRef}
    >
      {open ? (
        <>
          <div className="sheet-head">
            <h2 id={titleId} ref={titleRef} tabIndex={-1}>
              {t(device === "ipad" ? "pwa.ios.title.ipad" : "pwa.ios.title.iphone")}
            </h2>
            <button aria-label={t("pwa.ios.close")} className="card-close" onClick={onClose} type="button">
              <svg aria-hidden="true" className="shell-icon" focusable="false" viewBox="0 0 24 24">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <ol className="install-steps">
            <li>
              {t("pwa.ios.step1")}
              <svg aria-hidden="true" className="share-icon" focusable="false" viewBox="0 0 24 24">
                <path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1" />
              </svg>
            </li>
            <li>{t("pwa.ios.step2")}</li>
          </ol>
          <p className="pane-hint">{t("pwa.ios.note")}</p>
        </>
      ) : null}
    </dialog>
  );
}
