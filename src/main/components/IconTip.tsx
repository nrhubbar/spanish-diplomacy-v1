import { type JSX, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useT } from "../i18n/useT";
import "../i18n/en/common";

/** Only one note is open at a time: opening one tells the others to close. */
const openEvent = "icon-tip-open";
/** How long a pointer rests on an icon before its tooltip shows (desktop hover). */
export const hoverDelayMs = 400;

/**
 * Revision 3 (item 26): what an icon means. The icon is a button: a tap or click opens a small
 * note under it (touch has no hover), a resting mouse or keyboard focus shows the same note as a
 * tooltip, and Escape or a second tap closes it. `name` is the icon's meaning in a word or two
 * ("Barricades"); `note` says what it does. The note is never the only place a fact is shown.
 */
export function IconTip({ children, name, note }: { readonly children: ReactNode; readonly name: string; readonly note: string }): JSX.Element {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Set between a press and its click: the press focuses the button, and the click decides. */
  const pressing = useRef(false);

  useEffect(() => {
    const others = (event: Event): void => {
      if ((event as CustomEvent<string>).detail !== id) setOpen(false);
    };
    window.addEventListener(openEvent, others);
    return () => {
      window.removeEventListener(openEvent, others);
      clearTimeout(timer.current);
    };
  }, [id]);

  const show = (): void => {
    window.dispatchEvent(new CustomEvent(openEvent, { detail: id }));
    setOpen(true);
  };
  const hide = (): void => {
    clearTimeout(timer.current);
    setOpen(false);
  };

  return (
    <span className="icon-tip" data-open={open}>
      <button
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        aria-label={t("common.iconTip", { name })}
        className="icon-tip-button"
        onBlur={hide}
        onClick={() => {
          pressing.current = false;
          if (open) hide();
          else show();
        }}
        onFocus={() => {
          if (!pressing.current) show();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") hide();
        }}
        onPointerDown={() => {
          pressing.current = true;
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") timer.current = setTimeout(show, hoverDelayMs);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") hide();
        }}
        type="button"
      >
        {children}
      </button>
      {open ? (
        <span className="icon-tip-note" id={id} role="tooltip">
          <strong>{name}</strong> {note}
        </span>
      ) : null}
    </span>
  );
}
