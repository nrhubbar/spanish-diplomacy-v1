import type { JSX, ReactNode } from "react";

interface FoldProps {
  readonly children: ReactNode;
  /** A short figure beside the title, such as how many rows it holds. */
  readonly count?: ReactNode;
  /** Shown first, before the title. */
  readonly icon?: ReactNode;
  /** Open when it first appears; the player opens and closes it after that. */
  readonly open?: boolean;
  /** Names the section for styles and tests (`data-section`). */
  readonly section: string;
  readonly title: ReactNode;
}

/**
 * One collapsible section of a scroll (Revision 2): the card's sections, and the districts and
 * territories inside them. A native disclosure, so it opens with a tap or the keyboard and says
 * whether it is open without any code of ours.
 */
export function Fold({ children, count, icon, open = false, section, title }: FoldProps): JSX.Element {
  return (
    <details className="fold" data-section={section} open={open}>
      <summary className="fold-summary">
        {icon}
        <span className="fold-title">{title}</span>
        {count === undefined ? null : <span className="fold-count">{count}</span>}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
