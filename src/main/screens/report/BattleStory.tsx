import type { JSX, ReactNode } from "react";
import { requireFaction } from "../../engine/lookup";
import type { BattleStoryOutcome, Crisis, FactionId, Scenario } from "../../engine/types";
import { cssVariables } from "../../components/style";
import { IconTip } from "../../components/IconTip";
import { storyView } from "../../presentation/battle/story";
import { glyphs } from "../../presentation/words/glyphs";
import "../../i18n/en/battleStory";
import { useT } from "../../i18n/useT";

interface BattleStoryProps {
  /** The rolls in detail, folded away under the story. */
  readonly children?: ReactNode;
  /** Every crisis the battle began; absent: the story's own. */
  readonly crises?: readonly Crisis[];
  readonly scenario: Scenario;
  readonly story: BattleStoryOutcome;
  readonly viewer: FactionId | undefined;
}

/**
 * A battle with several sides, told in order: each side (the viewer's first, marked "You") with
 * how it fought, the defence it faced, its roll, its losses and where its units ended up, then who
 * holds the place and why. The info button explains the rule with this battle's numbers.
 */
export function BattleStory({ children, crises, scenario, story, viewer }: BattleStoryProps): JSX.Element {
  const t = useT();
  const view = storyView(scenario, story, viewer, crises);
  return (
    <div className="battle-story">
      <p className="battle-story-lead">
        <span>{view.lead}</span>
        <IconTip name={view.rule.name} note={view.rule.steps.slice(0, 1).join(" ")}>
          <span aria-hidden="true" className="battle-rule-icon">
            {glyphs.info}
          </span>
        </IconTip>
      </p>
      <ol className="battle-story-sides">
        {view.sides.map((side) => (
          <li
            className="battle-story-side"
            data-role={side.role}
            data-you={side.you}
            key={side.factionId}
            style={cssVariables({ "--faction-color": requireFaction(scenario, side.factionId).color })}
          >
            <h4 className="battle-story-name">
              {side.you ? <span className="battle-story-you">{t("battleStory.you")}</span> : null}
              <span className="battle-story-faction">{side.name}</span>
              <span className="battle-story-role">{side.roleText}</span>
            </h4>
            <ul className="battle-story-facts">
              {side.facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
            <ul className="battle-story-units">
              {side.units.map((unit) => (
                <li data-ending={unit.kind} key={unit.unitId}>
                  {unit.text}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <div className="battle-story-holder">
        {view.holder.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <details className="battle-story-rule">
        <summary>{view.rule.name}</summary>
        <ol>
          {view.rule.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>
      {children === undefined ? null : (
        <details className="battle-story-rolls">
          <summary>{t("battleStory.infoMore")}</summary>
          {children}
        </details>
      )}
    </div>
  );
}
