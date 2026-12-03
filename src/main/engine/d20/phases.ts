import { settleDepartures } from "../retreat";
import type { Phase, TurnDraft } from "../phases/draft";
import type { BattleInput } from "./battle";
import { resolveFront } from "./front";
import { resolveMeetings } from "./meeting";
import { roleBattles, settleStandingRoles, type StandingRoles, withoutRoles } from "./roles";
import { resolveStanding } from "./standing";

/** The turn's weather as the battles read it: this turn's roll if step 0 made one, else the start's (CT-44). */
function battleInput(draft: TurnDraft): BattleInput {
  return { scratch: draft.scratch, start: draft.input.start, weather: draft.systems.weather ?? draft.input.start.weather };
}

/** Step 4 (M20). */
export const fightMeetings: Phase = (draft) => {
  const meetings = resolveMeetings(draft.input.scenario, battleInput(draft), draft.armies, draft.orders.advances, draft.input.dice);
  return { ...draft, armies: meetings.armies, meetings };
};

/** Step 5 (M17-M19, D1-D7, P4, P5). */
export const fightBattles: Phase = (draft) => {
  const front = resolveFront(draft.input.scenario, {
    ...battleInput(draft),
    armies: draft.armies,
    continuing: draft.meetings.continuing,
    dice: draft.input.dice,
    firstIndex: draft.meetings.battles.length,
    origins: draft.orders.origins
  });
  return { ...draft, armies: front.armies, front };
};

/** Item 23: the draft with its standing roles settled against where the units now stand. */
function withRoles(draft: TurnDraft): TurnDraft {
  const { scenario, start } = draft.input;
  const roles = settleStandingRoles(scenario, start, draft.armies, draft.systems.standingRoles, roleBattles(draft.front.battles));
  const systems = withoutRoles(draft.systems);
  return { ...draft, systems: Object.keys(roles).length === 0 ? systems : { ...systems, standingRoles: roles } };
}

/** Step 7 (M27, C2, item 23), with its retreats (M21): the roles are set first, from this turn's assaults. */
export const fightStandingBattles: Phase = (draft) => {
  const ready = withRoles(draft);
  const { dice, scenario, start } = ready.input;
  const firstIndex = ready.meetings.battles.length + ready.front.battles.length;
  const foughtIn = new Set(ready.front.battles.map((pending) => pending.site.territoryId));
  const roles: StandingRoles = ready.systems.standingRoles ?? {};
  const standing = resolveStanding(scenario, battleInput(ready), ready.armies, dice, firstIndex, foughtIn, roles);
  const departures = settleDepartures(scenario, start, standing.armies, standing.leaving);
  return { ...ready, armies: departures.armies, settled: [...ready.settled, ...departures.settled], standing: standing.battles };
};

/** Item 23, after step 8's partition sweep: roles clear where only one side still has units. */
export const settleRolesAfterControl: Phase = withRoles;
