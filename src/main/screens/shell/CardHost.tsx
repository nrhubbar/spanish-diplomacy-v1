import { type JSX, type ReactNode, type Ref, useEffect, useId, useRef } from "react";
import { ShellIcon } from "../../components/header/ShellIcon";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { useDocked } from "./layout";
import { PaneGrip } from "./PaneGrip";

/** What the card host shows: one card, the only panel. */
export interface CardContent {
  /** The link above the title back to the card this one was opened from. */
  readonly back?: { readonly label: string; readonly onBack: () => void };
  readonly body: ReactNode;
  /** Reading with no controls of its own: the body is a tab stop, so a keyboard can scroll it. */
  readonly bodyFocusable?: boolean;
  /**
   * While set, the card shrinks to one bar with this in it, so the map stays free to tap (a
   * destination being chosen). The body is not mounted meanwhile.
   */
  readonly focus?: ReactNode;
  readonly footer?: ReactNode;
  /** The turn report on a phone: the card takes the whole stage (the top and bottom bars stay), so a battle's die and table fit. */
  readonly full?: boolean;
  /** A long list: on a phone the card may take 85% of the height instead of half. */
  readonly tall?: boolean;
  readonly title: string;
}

interface CardHostProps {
  readonly card: CardContent | undefined;
  readonly hostRef?: Ref<HTMLElement>;
  readonly onClose: () => void;
}

/**
 * The card host. Empty when nothing is chosen, so the map fills the screen. In portrait it
 * sits at the bottom, up to half the height (85% for a long list); from 900 px wide or in
 * landscape it is docked right, 400 px wide until the player drags its grip (item
 * 22; the stylesheet decides the rest). No tabs: what is not shown is not mounted.
 */
export function CardHost({ card, hostRef, onClose }: CardHostProps): JSX.Element | null {
  const titleId = useId();
  const hostId = useId();
  const docked = useDocked();
  const t = useT();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const title = card?.title;
  useEffect(() => {
    // A card that replaces another takes the keyboard focus its opener held (the button that
    // opened it is gone), so focus is never lost to the page.
    const active = document.activeElement;
    if (title !== undefined && (active === null || active === document.body)) titleRef.current?.focus();
  }, [title]);
  if (card === undefined) return null;
  const focusing = card.focus !== undefined;
  return (
    <aside
      aria-labelledby={titleId}
      className="card-host"
      data-focus={focusing}
      data-full={card.full === true}
      data-tall={card.tall === true}
      id={hostId}
      ref={hostRef}
    >
      {docked ? <PaneGrip paneId={hostId} /> : null}
      <div className="card-header">
        {card.back === undefined || focusing ? null : (
          <button className="card-back" onClick={card.back.onBack} type="button">
            <ShellIcon name="back" />
            <span>{card.back.label}</span>
          </button>
        )}
        <h2 className={focusing ? "visually-hidden" : "card-title"} id={titleId} ref={titleRef} tabIndex={-1}>
          {card.title}
        </h2>
        {focusing ? (
          <div className="card-focus" role="status">
            {card.focus}
          </div>
        ) : (
          <button aria-label={t("shell.card.close")} className="card-close" onClick={onClose} type="button">
            <ShellIcon name="close" />
          </button>
        )}
      </div>
      {focusing ? null : (
        <>
          <div className="card-body" key={card.title} {...(card.bodyFocusable === true ? { tabIndex: 0 } : {})}>
            {card.body}
          </div>
          {card.footer === undefined ? null : <div className="card-footer">{card.footer}</div>}
        </>
      )}
    </aside>
  );
}
