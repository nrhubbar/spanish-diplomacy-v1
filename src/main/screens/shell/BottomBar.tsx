import type { JSX, ReactNode } from "react";
import { ShellIcon, type ShellIconName } from "../../components/header/ShellIcon";

/** One button of the bottom bar: an icon with its word under it. */
export interface BarItem {
  /** A number in a badge beside the icon (the Orders count). */
  readonly count?: number;
  readonly icon: ShellIconName;
  readonly id: string;
  readonly label: string;
  readonly onPress: () => void;
  /** The card this button opens is the one shown. */
  readonly pressed: boolean;
}

/**
 * Map, Orders and Report, each with its word under the icon, then the screen's main button
 * (End turn on the planning screen). Menu, what More was, is at the top bar's right.
 * On a phone this is the bottom bar; docked (wide or landscape)
 * there is no bar: the three float as a small group at the map's bottom left and the main button
 * at its bottom right, left of the pane (the stylesheet places them).
 */
export function BottomBar({
  items,
  label,
  main
}: {
  readonly items: readonly BarItem[];
  readonly label: string;
  readonly main?: ReactNode;
}): JSX.Element {
  return (
    <nav aria-label={label} className="bottom-bar">
      <div className="bar-items">
        {items.map((item) => (
          <button
            aria-pressed={item.pressed}
            className="bar-button"
            data-bar={item.id}
            key={item.id}
            onClick={item.onPress}
            type="button"
          >
            <ShellIcon name={item.icon} />
            <span className="bar-label">{item.label}</span>
            {/* After the word, so the button reads "Orders 3"; the stylesheet sets it on the icon. */}
            {item.count === undefined || item.count === 0 ? null : (
              <>
                {" "}
                <span className="bar-count">{item.count}</span>
              </>
            )}
          </button>
        ))}
      </div>
      {main === undefined ? null : <div className="bar-main">{main}</div>}
    </nav>
  );
}
