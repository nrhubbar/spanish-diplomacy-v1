import { type JSX, useCallback } from "react";
import type { FactionDefinition } from "../../engine/types";
import { Flag } from "../../components/Flag";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { sendTreatyCommand, type TreatyCommand } from "../../state/gameActions";
import { clearTreatyRefusal, useTreatyRefusal } from "./refusals";
import { useDiplomacy } from "./context";
import { trustWords } from "./words";
import { refusalWords } from "./words";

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

/** Sends a treaty command to the host, and clears what it last refused. */
export function useTreaty(): (command: TreatyCommand) => void {
  const dispatch = useAppDispatch();
  return useCallback((command) => {
    clearTreatyRefusal();
    dispatch(sendTreatyCommand(command));
  }, [dispatch]);
}

/** What the host last turned down, said in place. */
export function RefusalLine(): JSX.Element | null {
  const t = useT();
  const { scenario } = useDiplomacy();
  const refused = useTreatyRefusal();
  if (refused === undefined) return null;
  const text = refused.kind === "treaty" ? refusalWords(scenario, refused.refusal) : refused.code === "turn-ended" ? t("diplomacyScreen.ended") : t("diplomacyScreen.otherRefusal");
  return <p className="dip-refusal" role="alert">{text}</p>;
}
