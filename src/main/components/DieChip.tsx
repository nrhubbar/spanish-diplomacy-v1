import type { JSX } from "react";
import { useT } from "../i18n/useT";
import "../i18n/en/common";
import { signedTenths } from "../presentation/numbers";
import { LineIcon } from "./LineIcon";

/** The die's face, drawn once for every chip. */
export function DieIcon({ label }: { readonly label?: string }): JSX.Element {
  return (
    <LineIcon name="die" {...(label === undefined ? {} : { label })}>
      <rect height="16" rx="3" width="16" x="4" y="4" />
      <path d="M9 9h.01M15 9h.01M9 15h.01M15 15h.01" strokeWidth="2.6" />
    </LineIcon>
  );
}

/**
 * Revision 3 (item 7): a small die and a signed number, for anything that changes a battle's
 * roll. Values read as the attacker's roll: + helps the attacker, − the defender. A value of 0
 * still shows ("+0"), so a fact that could change the roll always says so.
 */
export function DieChip({ value }: { readonly value: number }): JSX.Element {
  const t = useT();
  const text = value === 0 ? "+0" : signedTenths(value);
  return (
    <span className="die-chip" data-sign={value > 0 ? "plus" : value < 0 ? "minus" : "zero"}>
      <DieIcon />
      <span aria-hidden="true">{text}</span>
      <span className="visually-hidden">{t("common.dieValue", { value: text })}</span>
    </span>
  );
}
