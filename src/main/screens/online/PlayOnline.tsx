import type { JSX } from "react";
import { useNavigate } from "react-router";
import { paths } from "../../state/routing";
import "../../i18n/en/home";
import { useT } from "../../i18n/useT";
import { useRemote } from "./useRemote";

/** Play online, beside local play. The online client loads when the Start screen shows; the button appears only if this build has online play. */
export default function PlayOnline(): JSX.Element | null {
  const t = useT();
  const navigate = useNavigate();
  const state = useRemote();
  if (state.status !== "ready") return null;
  // Secondary: the main button is a game on this phone; this one is playing with other people.
  return <button className="secondary-button" onClick={() => { void navigate(paths.online); }} type="button">{t("home.start.online")}</button>;
}
