import { type JSX, useContext } from "react";
import { ReactReduxContext } from "react-redux";
import { buttonClicked } from "../state/audioSlice";
import { LucideIcon, type LucideName } from "./icons/lucide";

/** A dispatcher of the quiet click every menu and screen button makes. Game controls keep their own sounds. */
export function useClick(): () => void {
  // Outside a store (a card drawn on its own) there is nothing to hear the click.
  const store = useContext(ReactReduxContext)?.store;
  return () => {
    store?.dispatch(buttonClicked());
  };
}

/** A menu button: an icon and one word. `main` is the red one; the rest are quiet. */
export function MenuButton({
  busy,
  icon,
  label,
  onPress,
  tone = "secondary"
}: {
  readonly busy?: boolean;
  readonly icon: LucideName;
  readonly label: string;
  readonly onPress: () => void;
  readonly tone?: "main" | "secondary";
}): JSX.Element {
  const click = useClick();
  return (
    <button
      aria-busy={busy}
      className={tone === "main" ? "menu-button" : "menu-button secondary-button"}
      onClick={() => {
        click();
        onPress();
      }}
      type="button"
    >
      <LucideIcon name={icon} />
      <span>{label}</span>
    </button>
  );
}
