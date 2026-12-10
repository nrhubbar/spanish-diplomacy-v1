import type { JSX } from "react";
import { useNavigate } from "react-router";
import "../i18n/en/home";
import { useT } from "../i18n/useT";
import { useClick } from "./MenuButton";

/** How the button looks where it stands: a screen's footer (`screen`, the quiet button), or the top of a card (`card`). */
export type BackLook = "card" | "screen";

const looks: Readonly<Record<BackLook, string>> = { card: "dip-back", screen: "secondary-button" };

export type BackButtonProps = {
  /** The words on the button; "Back" when none are given. */
  readonly label?: string;
  readonly look?: BackLook;
  /** Standing at the very top of a screen, above its title (Settings, Credits). */
  readonly top?: boolean;
} & (
  | {
      /** A path to go to (`paths`, `onlinePaths`). */
      readonly to: string;
    }
  | {
      /** What going back does, when it is not a path (a card's place in the store). */
      readonly onBack: () => void;
    }
);

/**
 * The way back from a screen or a card: one button, the same size and words everywhere.
 *
 *   <BackButton to={paths.home} />                          a screen's footer, "Back"
 *   <BackButton look="card" label={t("chatScreen.back")} onBack={() => dispatch(openList())} />
 */
export function BackButton(props: BackButtonProps): JSX.Element {
  const look = props.look ?? "screen";
  return "to" in props ? (
    <BackTo label={props.label} look={look} to={props.to} top={props.top === true} />
  ) : (
    <Back label={props.label} look={look} onBack={props.onBack} top={props.top === true} />
  );
}

/** A path to go to: only this one needs the router, so a card drawn outside one can still go back. */
function BackTo({
  to,
  ...rest
}: {
  readonly label: string | undefined;
  readonly look: BackLook;
  readonly to: string;
  readonly top: boolean;
}): JSX.Element {
  const navigate = useNavigate();
  return (
    <Back
      {...rest}
      onBack={() => {
        void navigate(to);
      }}
    />
  );
}

function Back({
  label,
  look,
  onBack,
  top
}: {
  readonly label: string | undefined;
  readonly look: BackLook;
  readonly onBack: () => void;
  readonly top: boolean;
}): JSX.Element {
  const t = useT();
  const click = useClick();
  return (
    <button
      className={top ? `${looks[look]} back-top` : looks[look]}
      onClick={() => {
        // Screens click; a card in a game is a game control and keeps its own sound.
        if (look === "screen") click();
        onBack();
      }}
      type="button"
    >
      {label ?? t("home.back")}
    </button>
  );
}
