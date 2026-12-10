import { type JSX, type ReactNode, useState } from "react";
import { Flag } from "../../../components/Flag";
import type { FactionDefinition, FactionId } from "../../../engine/types";
import { useT } from "../../../i18n/useT";
import "../../../i18n/en/chatScreen";
import { useDiplomacy } from "../context";
import { type Stance, stanceOf, stances } from "../../../presentation/screens/diplomacy/model";

/** Past this many sides, the neutral ones fold, as they do in the list of sides. */
const foldFrom = 8;

const pickWords = {
  allied: "chatScreen.pickAllied",
  neutral: "chatScreen.pickNeutral",
  rival: "chatScreen.pickRival",
  war: "chatScreen.pickWar"
} as const satisfies Record<Stance, string>;

interface PickProps {
  /** The sides to choose from, in the scenario's order. */
  readonly from: readonly FactionDefinition[];
  /** One tap chooses one side (a question), or taps turn sides on and off (a group). */
  readonly many?: boolean;
  readonly onPick: (id: FactionId) => void;
  readonly picked?: ReadonlySet<FactionId>;
}

/**
 * The same grouped list the treaty builder offers: allies, then those at war, rivals, and the
 * neutral sides (folded when there are many). Each side is a real button; a chosen one says so in
 * words and with a tick, not by colour.
 */
export function SidePick({ from, many = false, onPick, picked = new Set() }: PickProps): JSX.Element {
  const t = useT();
  const { scenario, state, viewer } = useDiplomacy();
  const [open, setOpen] = useState(false);
  const total = scenario.factions.length;
  return (
    <div className="chat-pick">
      {stances.map((stance: Stance) => {
        const group = from.filter((faction) => stanceOf(scenario, state, viewer, faction.id) === stance);
        if (group.length === 0) return null;
        const fold = stance === "neutral" && total > foldFrom && group.length > 3;
        const heading = fold
          ? t("chatScreen.neutralFold", { count: group.length })
          : t(pickWords[stance], { count: group.length });
        const list: ReactNode = (
          <ul className="dip-rows">
            {group.map((faction) => {
              const chosen = picked.has(faction.id);
              return (
                <li key={faction.id}>
                  <button
                    aria-pressed={many ? chosen : undefined}
                    className="dip-row chat-pick-row"
                    data-pick={faction.id}
                    onClick={() => {
                      onPick(faction.id);
                    }}
                    type="button"
                  >
                    <span className="dip-side">
                      <Flag faction={faction} />
                      <span className="dip-side-name">{faction.name}</span>
                    </span>
                    {chosen ? (
                      <span className="chat-chosen">
                        <span aria-hidden="true">{"✓ "}</span>
                        {t("chatScreen.chosenWord")}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        );
        return (
          <div className="dip-group" data-stance={stance} key={stance}>
            <h4 className="dip-group-head">
              {fold ? (
                <button
                  aria-expanded={open}
                  className="dip-fold"
                  onClick={() => {
                    setOpen(!open);
                  }}
                  type="button"
                >
                  {heading}
                </button>
              ) : (
                heading
              )}
            </h4>
            {fold && !open ? null : list}
          </div>
        );
      })}
    </div>
  );
}
