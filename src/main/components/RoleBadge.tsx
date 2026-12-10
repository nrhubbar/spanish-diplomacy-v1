import type { JSX } from "react";
import { roleWord, type StandingRoleKind } from "../presentation/battle/standing";
import { FactIcon } from "./icons/factIcons";

/**
 * A side's role in a contested place's standing battle, as a badge: the
 * facts grid's attack or defence icon, then the word. The word names it; the icon is decorative.
 */
export function RoleBadge({ role }: { readonly role: StandingRoleKind }): JSX.Element {
  return (
    <span className="role-badge" data-role={role}>
      <span aria-hidden="true">
        <FactIcon kind={role === "attacker" ? "attack" : "defence"} label="" />
      </span>
      <span>{roleWord(role)}</span>
    </span>
  );
}
