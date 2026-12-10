import { type JSX, type ReactNode, type SyntheticEvent, useEffect, useId, useRef } from "react";
import { ShellIcon } from "../../components/header/ShellIcon";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";

/** One page of Menu: its list, or a page a row opens (Rules, Legend, Settings...). */
export interface MenuPage {
  /** The link above the title back to Menu's list; the list itself has none. */
  readonly back?: { readonly label: string; readonly onBack: () => void };
  readonly body: ReactNode;
  /** Reading with no controls of its own: the body is a tab stop, so a keyboard can scroll it. */
  readonly bodyFocusable?: boolean;
  readonly title: string;
}

interface MenuDialogProps {
  readonly onClose: () => void;
  readonly open: boolean;
  readonly page: MenuPage;
}

/**
 * Menu on its own layer, a native modal `<dialog>` over the
 * whole screen, never the card host, so the card underneath keeps its state. Full screen on a
 * phone, a centred panel on a wide screen (the stylesheet decides). `showModal` keeps the focus
 * inside (the page behind is inert); the title takes the focus on opening and on each page, and
 * Escape or Close hand it back to whatever opened Menu (its top bar button).
 */
export function MenuDialog({ onClose, open, page }: MenuDialogProps): JSX.Element {
  const t = useT();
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
    } else if (!open && dialog.open) {
      dialog.close();
      if (opener.current instanceof HTMLElement) opener.current.focus();
      opener.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (open) titleRef.current?.focus();
  }, [open, page.title]);

  // Escape (the dialog's cancel) closes through the screen's state, so the two never disagree.
  const cancel = (event: SyntheticEvent): void => {
    event.preventDefault();
    onClose();
  };

  return (
    <dialog
      aria-labelledby={titleId}
      className="menu-dialog"
      data-own-escape
      onCancel={cancel}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Menu's own: React takes the dialog's content away before the key reaches the window,
        // where the screen's Escape (useEscape) would no longer see it came from here and close the card too.
        event.stopPropagation();
        cancel(event);
      }}
      ref={dialogRef}
    >
      {open ? (
        <>
          <div className="card-header">
            {page.back === undefined ? null : (
              <button className="card-back" onClick={page.back.onBack} type="button">
                <ShellIcon name="back" />
                <span>{page.back.label}</span>
              </button>
            )}
            <h2 className="card-title" id={titleId} ref={titleRef} tabIndex={-1}>
              {page.title}
            </h2>
            <button aria-label={t("shell.card.close")} className="card-close" onClick={onClose} type="button">
              <ShellIcon name="close" />
            </button>
          </div>
          <div className="card-body" key={page.title} {...(page.bodyFocusable === true ? { tabIndex: 0 } : {})}>
            {page.body}
          </div>
        </>
      ) : null}
    </dialog>
  );
}
