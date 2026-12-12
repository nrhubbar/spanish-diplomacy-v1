import { type JSX, useCallback } from "react";
import type { FactionDefinition } from "../../engine/types";
import { Flag } from "../../components/Flag";
import { LucideIcon, type LucideName } from "../../components/icons/lucide";
import type { Clause, Scenario } from "../../engine/types";
import { termRow } from "../../presentation/diplomacy/treaties";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { sendTreatyCommand, type TreatyCommand } from "../../state/gameActions";
import { useDiplomacy } from "./context";
import { trustWords } from "../../presentation/screens/diplomacy/words";
import { refusalWords } from "../../presentation/screens/diplomacy/words";

/** A short bar and its words: how far a side trusts you. The bar is not the only way to read it. */
export function TrustBar({ trust }: { readonly trust: number }): JSX.Element {
  const label = trustWords(trust);
  return (
    <span aria-label={label} className="dip-trust" role="img">
      <span className="dip-trust-fill" style={{ width: `${String(Math.max(4, Math.min(100, trust)))}%` }} />
    </span>
  );
}

/** A side's flag and name. */
export function SideBadge({ faction }: { readonly faction: FactionDefinition }): JSX.Element {
  return (
    <span className="dip-side">
      <Flag faction={faction} />
      <span className="dip-side-name">{faction.name}</span>
    </span>
  );
}

/** Sends a treaty command to the host; sending clears what it last refused (`ui` slice). */
export function useTreaty(): (command: TreatyCommand) => void {
  const dispatch = useAppDispatch();
  return useCallback(
    (command) => {
      dispatch(sendTreatyCommand(command));
    },
    [dispatch]
  );
}

/** What the host last turned down, said in place. */
export function RefusalLine(): JSX.Element | null {
  const t = useT();
  const { scenario } = useDiplomacy();
  const refused = useAppSelector((root) => root.ui.view.treaty.refused);
  if (refused === undefined) return null;
  const text =
    refused.kind === "treaty"
      ? refusalWords(scenario, refused.refusal)
      : refused.code === "turn-ended"
        ? t("diplomacyScreen.ended")
        : t("diplomacyScreen.otherRefusal");
  return (
    <p className="dip-refusal" role="alert">
      {text}
    </p>
  );
}

/** A button's face: its icon and one word. */
export function IconWord({ icon, word }: { readonly icon: LucideName; readonly word: string }): JSX.Element {
  return (
    <span className="dip-icon-word">
      <LucideIcon name={icon} />
      <span>{word}</span>
    </span>
  );
}

/**
 * The terms of a treaty as a table: one row for each clause, From, Gives, To. The caption says how
 * long it lasts. Names wrap, so it fits a narrow phone without scrolling sideways.
 */
export function TermsTable({
  caption,
  clauses,
  scenario
}: {
  readonly caption: string;
  readonly clauses: readonly Clause[];
  readonly scenario: Scenario;
}): JSX.Element {
  const t = useT();
  return (
    <table className="dip-terms">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{t("diplomacyScreen.termFrom")}</th>
          <th scope="col">{t("diplomacyScreen.termGives")}</th>
          <th scope="col">{t("diplomacyScreen.termTo")}</th>
        </tr>
      </thead>
      <tbody>
        {clauses.map((clause, index) => {
          const row = termRow(scenario, clause);
          return (
            <tr key={index}>
              <td>{row.from}</td>
              <td>{row.gives}</td>
              <td>{row.to}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
