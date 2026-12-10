import type { JSX } from "react";
import { useNavigate } from "react-router";
import { MenuButton } from "../../components/MenuButton";
import { onlinePaths } from "../../state/routing";
import "../../i18n/en/home";
import { useT } from "../../i18n/useT";
import { useRemote } from "./useRemote";

/** Online, beside local play. The online client loads when the Start screen shows; the button appears only if this build has online play. */
export default function PlayOnline(): JSX.Element | null {
  const t = useT();
  const navigate = useNavigate();
  const state = useRemote();
  if (state.status !== "ready") return null;
  return (
    <MenuButton
      icon="globe"
      label={t("home.menu.online")}
      onPress={() => {
        void navigate(onlinePaths.games);
      }}
    />
  );
}
