import { type JSX, useEffect, useId, useMemo, useState } from "react";
import type { DraftBody } from "../../engine/types";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { loadAiDiplomacyWords, reasonLine, suggestionLine } from "../../presentation/diplomacy/aiReasonWords";
import { useGameClient } from "../../hooks";
import type { Advice, Fix } from "./computer";
import { useDiplomacy } from "./context";
import { adviceRefusalWords, sideName } from "../../presentation/screens/diplomacy/words";

/**
 * "What would they say?", folded away until asked for. The host answers, for each computer side in
 * the treaty, from that computer's own view: a band (will sign, might sign, would refuse), the
 * reasons that rest on public facts, and the changes that would make it sign, each a button that
 * makes the change. No number is ever shown. A refusal of the question is said in place. It asks
 * when the draft changes and the drop-down is open, after a short pause, never on every draw. It
 * never asks about another person.
 */
const verdictWords = {
  close: "diplomacyScreen.mightSign",
  refuse: "diplomacyScreen.wouldRefuse",
  sign: "diplomacyScreen.willSign"
} as const;

/** How long the draft must stand still before the host is asked. */
export const askAfterMs = 250;

export function Opinions({
  body,
  onFix
}: {
  readonly body: DraftBody;
  readonly onFix: (fix: Fix) => void;
}): JSX.Element {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState<Advice | undefined>(undefined);
  const [wordsReady, setWordsReady] = useState(false);
  const { assignments, scenario, viewer } = useDiplomacy();
  const client = useGameClient();
  const computers = useMemo(
    () => body.parties.filter((party) => party !== viewer && assignments[party] === "computer"),
    [assignments, body.parties, viewer]
  );
  const people = body.parties.some((party) => party !== viewer && assignments[party] !== "computer");
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    void loadAiDiplomacyWords().then(() => {
      if (current) setWordsReady(true);
    });
    return () => {
      current = false;
    };
  }, [open]);
  useEffect(() => {
    if (!open || body.clauses.length === 0 || computers.length === 0) return undefined;
    let current = true;
    const timer = window.setTimeout(() => {
      // The answer before stays until the new one comes, so a quick host never makes it flicker.
      const asked: Promise<Advice> =
        client?.advise(viewer, body) ?? Promise.resolve({ ok: false, refusal: { code: "not-your-seat" } });
      asked.then(
        (reply) => {
          if (current) setAnswer(reply);
        },
        () => {
          if (current) setAnswer({ ok: false, refusal: { code: "unavailable" } });
        }
      );
    }, askAfterMs);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [body, client, computers.length, open, viewer]);
  const context = { clauses: body.clauses, scenario, you: viewer };
  const shown = open && body.clauses.length > 0 && computers.length > 0 ? answer : undefined;
  return (
    <section className="dip-opinions" data-open={open}>
      <h4>
        <button
          aria-controls={`${id}-body`}
          aria-expanded={open}
          className="dip-fold"
          onClick={() => {
            setOpen(!open);
          }}
          type="button"
        >
          {t("diplomacyScreen.opinionsHeading")}
        </button>
      </h4>
      <div hidden={!open} id={`${id}-body`}>
        {computers.length === 0 ? <p className="dip-note">{t("diplomacyScreen.opinionsNone")}</p> : null}
        {shown === undefined ? null : !shown.ok ? (
          <p className="dip-refusal" role="alert">
            {adviceRefusalWords(scenario, shown.refusal)}
          </p>
        ) : (
          shown.advice.map((advice) => (
            <div className="dip-opinion" data-verdict={advice.verdict} key={advice.faction}>
              <p className="dip-verdict">
                {t(verdictWords[advice.verdict], { name: sideName(scenario, advice.faction) })}
              </p>
              {advice.verdict === "sign" || !wordsReady ? null : (
                <>
                  <ul aria-label={t("diplomacyScreen.reasonsHeading")} className="dip-list">
                    {advice.reasons
                      .filter((reason) => reason.amount < 0)
                      .map((reason, index) => (
                        <li key={index}>{reasonLine(context, reason)}</li>
                      ))}
                  </ul>
                  {advice.suggestions.length === 0 ? (
                    advice.verdict === "refuse" ? (
                      <p className="dip-note">{t("diplomacyScreen.noFix")}</p>
                    ) : null
                  ) : (
                    <ul aria-label={t("diplomacyScreen.fixesHeading")} className="dip-fixes">
                      {advice.suggestions.map((fix, index) => (
                        <li key={index}>
                          <button
                            className="dip-button"
                            data-fix={fix.code}
                            onClick={() => {
                              onFix(fix);
                            }}
                            type="button"
                          >
                            {suggestionLine(context, fix)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          ))
        )}
        {people && open ? <p className="dip-note">{t("diplomacyScreen.opinionsPeople")}</p> : null}
      </div>
    </section>
  );
}
