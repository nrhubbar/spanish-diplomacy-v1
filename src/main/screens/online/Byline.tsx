import type { JSX } from "react";
import { Flag } from "../../components/Flag";
import type { FactionDefinition } from "../../engine/types";

/** A person's name with their faction's flag in parentheses; the faction's name is there for a screen reader. */
export function Byline({ faction, name }: { readonly faction: FactionDefinition; readonly name: string }): JSX.Element {
  return (
    <span className="byline">
      {name} (<Flag faction={faction} />
      <span className="visually-hidden">{faction.name}</span>)
    </span>
  );
}
