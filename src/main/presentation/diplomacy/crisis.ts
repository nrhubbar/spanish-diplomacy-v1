import type { Crisis, CrisisEndedOutcome, FactionId, Scenario, TerritoryId, TurnOutcome } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/crisis";
import { deadlineLabel } from "../battle/story";
import { factionName, territoryName } from "../words/names";

/**
 * The crisis banner's words: a crisis the viewer is in, with who, where, by when and what settles
 * it, or how one that ended came out. Pure: the banner only lays the notices out.
 */

export interface CrisisNotice {
  readonly crisis: Crisis;
  /** The side across from the viewer in it. */
  readonly counterpart: FactionId;
  /** One short line for the folded banner: the deadline, or how it ended. */
  readonly brief: string;
  /** The label of the button that opens the place. */
  readonly openLabel: string;
  /** The same button named in full for a screen reader. */
  readonly openName: string;
  /** The label of the button that draws up Military Access; absent once the crisis is over. */
  readonly drawLabel?: string;
  readonly drawName?: string;
  readonly key: string;
  readonly place: TerritoryId;
  /** `open`: still to settle. The others: how it ended. */
  readonly status: "open" | CrisisEndedOutcome["how"];
  readonly text: string;
  readonly title: string;
  /** Whether the viewer holds the place (and may grant) or stayed without access (and may ask). */
  readonly viewerHolds: boolean;
}

const involves = (crisis: Crisis, viewer: FactionId): boolean => crisis.holder === viewer || crisis.other === viewer;

/** The crises that ended this turn, from its outcomes. */
export function endedCrises(outcomes: readonly TurnOutcome[]): readonly CrisisEndedOutcome[] {
  return outcomes.filter((outcome): outcome is CrisisEndedOutcome => outcome.kind === "crisis-ended");
}

const endings = {
  access: "crisis.endedAccess",
  settled: "crisis.endedSettled",
  war: "crisis.endedWar",
  withdrawn: "crisis.endedWithdrawn"
} as const;

const briefs = {
  access: "crisis.briefAccess",
  settled: "crisis.briefSettled",
  war: "crisis.briefWar",
  withdrawn: "crisis.briefWithdrawn"
} as const;

/**
 * The viewer's crises: those still open (the board's `diplomacy.crises`), then those that ended in
 * the turn just reported. The planning screen passes no ended ones, so each shows once. With
 * `prefill` false (treaties are drawn up while a turn is planned) or a scenario whose treaties
 * cannot carry Military Access, the button says it opens talks.
 */
export function crisisNotices(
  scenario: Scenario,
  viewer: FactionId | undefined,
  open: readonly Crisis[],
  ended: readonly CrisisEndedOutcome[] = [],
  prefill = true
): readonly CrisisNotice[] {
  if (viewer === undefined) return [];
  // Military Access is filled in only where a treaty can carry it and the builder is open to send it.
  const withAccess = prefill && scenario.diplomacy?.clauses.includes("passage") === true;
  const notice = (crisis: Crisis, status: CrisisNotice["status"]): CrisisNotice => {
    const place = territoryName(scenario, crisis.territoryId);
    const holder = factionName(scenario, crisis.holder);
    const other = factionName(scenario, crisis.other);
    const viewerHolds = crisis.holder === viewer;
    const base = {
      crisis,
      counterpart: viewerHolds ? crisis.other : crisis.holder,
      key: `${status}:${crisis.territoryId}:${crisis.holder}:${crisis.other}`,
      openLabel: t("crisis.openPlace", { place }),
      openName: t("crisis.openPlaceLabel", { place }),
      place: crisis.territoryId,
      status,
      viewerHolds
    };
    if (status === "open") {
      const when = deadlineLabel(scenario, crisis.deadlineTurn);
      return {
        ...base,
        brief: t("crisis.briefOpen", { when }),
        drawName: !withAccess
          ? t("crisis.talksLabel", { counterpart: viewerHolds ? other : holder })
          : viewerHolds
            ? t("crisis.drawHolderLabel", { other })
            : t("crisis.drawOtherLabel", { holder }),
        drawLabel: !withAccess
          ? t("crisis.talks", { counterpart: viewerHolds ? other : holder })
          : viewerHolds
            ? t("crisis.drawHolder", { other })
            : t("crisis.drawOther", { holder }),
        text: viewerHolds ? t("crisis.holder", { other, place, when }) : t("crisis.other", { holder, place, when }),
        title: t("crisis.title", { place })
      };
    }
    return {
      ...base,
      brief: t(briefs[status]),
      text: t(endings[status], { holder, other }),
      title: t("crisis.endedTitle", { place })
    };
  };
  return [
    ...open.filter((crisis) => involves(crisis, viewer)).map((crisis) => notice(crisis, "open")),
    ...ended.filter((outcome) => involves(outcome.crisis, viewer)).map((outcome) => notice(outcome.crisis, outcome.how))
  ];
}
