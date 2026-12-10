import {
  type CSSProperties,
  type JSX,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n/useT";
import "../i18n/en/common";

/** Only one note is open at a time: opening one tells the others to close. */
const openEvent = "icon-tip-open";
/** How long a pointer rests on an icon before its tooltip shows (desktop hover). */
export const hoverDelayMs = 400;
/** The gap kept between a note and the screen's edge, and between a note and its icon. */
const edge = 8;
const gap = 6;

/** Where a note of this size goes: under its icon, or above it when there is no room under; always inside the viewport. */
export function placeNote(
  anchor: { readonly bottom: number; readonly left: number; readonly right: number; readonly top: number },
  note: { readonly height: number; readonly width: number },
  view: { readonly height: number; readonly width: number }
): { readonly left: number; readonly top: number } {
  const middle = (anchor.left + anchor.right) / 2 - note.width / 2;
  const left = Math.max(edge, Math.min(middle, view.width - note.width - edge));
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - note.height;
  const top = below + note.height > view.height - edge && above >= edge ? above : below;
  return { left, top };
}

/**
 * The one tooltip of the app: what an icon means. The icon is a button: a tap or click opens a
 * note by it (touch has no hover), a resting mouse or keyboard focus shows the same note, and
 * Escape, a second tap or a tap elsewhere closes it. The note is drawn in the page's top layer
 * (the native popover, in a portal on the body, or in the dialog the icon is in), placed in the viewport and flipped to stay on
 * screen, so no scrolling or clipping container of the card can hide it and no sibling covers
 * it. The button names itself, and `aria-describedby` points at the note while it is open.
 * `name` is the icon's meaning in a word or two ("Barricades"); `note` says what it does; with
 * no `note` the note is `name` alone. `label` overrides the button's accessible name.
 */
export function IconTip({
  children,
  label,
  name,
  note
}: {
  readonly children: ReactNode;
  readonly label?: string;
  readonly name: string;
  readonly note?: string;
}): JSX.Element {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ readonly left: number; readonly top: number } | undefined>(undefined);
  /** Where the note is drawn: the body, or the open dialog the icon is in (a modal one leaves everything outside it inert). */
  const [host, setHost] = useState<Element | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const button = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLSpanElement>(null);
  /** Set between a press and its click: the press focuses the button, and the click decides. A touch focuses after its pointerup, so only a cancelled press (a scroll or drag) or a blur ends it early. */
  const pressing = useRef(false);

  useEffect(() => {
    const others = (event: Event): void => {
      if ((event as CustomEvent<string>).detail === id) return;
      // Another note opened: this one closes, and a hover still waiting to show it is dropped.
      clearTimeout(timer.current);
      setOpen(false);
    };
    window.addEventListener(openEvent, others);
    return () => {
      window.removeEventListener(openEvent, others);
      clearTimeout(timer.current);
    };
  }, [id]);

  const place = (): void => {
    const anchor = button.current?.getBoundingClientRect();
    const shown = noteRef.current;
    /* v8 ignore next -- both refs are set whenever the note is open */
    if (anchor === undefined || shown === null) return;
    const view = { height: document.documentElement.clientHeight, width: document.documentElement.clientWidth };
    setAt(placeNote(anchor, { height: shown.offsetHeight, width: shown.offsetWidth }, view));
  };

  // Opening: into the top layer, then placed before the first paint; kept placed while the page moves.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const shown = noteRef.current;
    if (typeof shown?.showPopover === "function") shown.showPopover();
    place();
    // Escape is taken in the capture phase and goes no further: it closes the note and nothing
    // that holds it (the card's Escape, a dialog's cancel), however the note was opened.
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    const away = (event: Event): void => {
      if (button.current?.contains(event.target as Node) !== true) setOpen(false);
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", away);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", away);
    };
  }, [open]);

  const show = (): void => {
    setHost(button.current?.closest("dialog") ?? undefined);
    window.dispatchEvent(new CustomEvent(openEvent, { detail: id }));
    setOpen(true);
  };
  const hide = (): void => {
    clearTimeout(timer.current);
    setOpen(false);
  };
  const style: CSSProperties = at === undefined ? { visibility: "hidden" } : { left: at.left, top: at.top };

  return (
    <span className="icon-tip" data-open={open}>
      <button
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        aria-label={label ?? t("common.iconTip", { name })}
        className="icon-tip-button"
        onBlur={() => {
          pressing.current = false;
          hide();
        }}
        onPointerCancel={() => {
          pressing.current = false;
        }}
        onClick={() => {
          pressing.current = false;
          if (open) hide();
          else show();
        }}
        onFocus={() => {
          if (!pressing.current) show();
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
        ref={button}
        type="button"
      >
        {children}
      </button>
      {open
        ? createPortal(
            <span
              className="icon-tip-note"
              id={id}
              {...(typeof HTMLElement.prototype.showPopover === "function" ? { popover: "manual" } : {})}
              ref={noteRef}
              role="tooltip"
              style={style}
            >
              {note === undefined ? (
                name
              ) : (
                <>
                  <strong>{name}</strong> {note}
                </>
              )}
            </span>,
            host ?? document.body
          )
        : null}
    </span>
  );
}
