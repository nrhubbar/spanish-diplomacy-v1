import type { JSX, ReactNode } from "react";

/**
 * A small line drawing on a 24-unit grid, in the text's colour: the icon before a button's word,
 * or a figure's icon in a facts grid. Decorative unless `label` names it.
 */
export function LineIcon({
  children,
  label,
  name
}: {
  readonly children: ReactNode;
  readonly label?: string;
  readonly name: string;
}): JSX.Element {
  const spoken = label === undefined ? { "aria-hidden": true } : { "aria-label": label, role: "img" };
  return (
    <svg {...spoken} className="line-icon" data-icon={name} focusable="false" viewBox="0 0 24 24">
      {children}
    </svg>
  );
}
