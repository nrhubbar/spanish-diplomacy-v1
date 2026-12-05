import { onGroundBoard } from "../air/pieces";
import { declareWar } from "../diplomacy/pacts";
import "../diplomacy/scratch";
import { diplomacyOf, withDiplomacy } from "../diplomacy/state";
import { atWar, Ledger } from "../diplomacy/trust";
import type { TurnDraft } from "../phases/draft";
import type { Breach, Crisis, DiplomacyState, DiplomacyTurnOutcome, FactionId, GameState } from "../types";
import { hasMilitaryAccess } from "./sides";

/** The board the battle steps read: the start, with this turn's treaties, wars and crises. */
export function draftBoard(draft: TurnDraft): GameState {
  const { diplomacy } = draft.systems;
  const rest = Object.fromEntries(Object.entries(draft.input.start).filter(([key]) => key !== "diplomacy")) as unknown as GameState;
  return diplomacy === undefined ? rest : { ...rest, diplomacy };
}

/**
 * The crises the territory battles began are opened: kept in the public `diplomacy.crises`, and
 * reported. A pair already in a crisis at that place keeps its first deadline.
 */
export function openCrises(draft: TurnDraft, crises: readonly Crisis[]): TurnDraft {
  if (crises.length === 0) return draft;
  const before = diplomacyOf(draft.systems);
  const open: Crisis[] = [...(before.crises ?? [])];
  const outcomes: DiplomacyTurnOutcome[] = [];
  for (const crisis of crises) {
    const known = open.some((entry) => entry.territoryId === crisis.territoryId
      && ((entry.holder === crisis.holder && entry.other === crisis.other) || (entry.holder === crisis.other && entry.other === crisis.holder)));
    if (known) continue;
    open.push(crisis);
    outcomes.push({ crisis, kind: "crisis-started" });
  }
  return { ...draft, events: [...draft.events, ...outcomes], systems: withDiplomacy(draft.systems, { ...before, crises: open }) };
}

/**
 * Each open crisis, before the standing battles: settled when the holder has granted the other
 * Military Access there (a treaty signed this turn counts), or when one side has no ground army
 * left there (it moved them all out, or lost them); ended when the two are already at war. At its
 * deadline turn, unsettled, the two sides go to war by the same path as a declaration (their
 * treaties end, and the side that stayed without access leaves the pacts they share, a breach
 * charged at the income step), and they fight there in this turn's standing battle.
 */
export function settleCrises(draft: TurnDraft): TurnDraft {
  const rules = draft.input.scenario.diplomacy;
  const crises = diplomacyOf(draft.systems).crises ?? [];
  if (rules === undefined || crises.length === 0) return draft;
  const { scenario, start } = draft.input;
  const turn = start.turnNumber;
  let board = draftBoard(draft);
  const ledger = new Ledger(rules.trust, diplomacyOf(board).trust);
  const outcomes: DiplomacyTurnOutcome[] = [];
  const breaches: Breach[] = [];
  const kept: Crisis[] = [];
  const there = (crisis: Crisis, factionId: FactionId): boolean => Object.values(draft.armies).some((unit) => unit.factionId === factionId
    && unit.territoryId === crisis.territoryId && onGroundBoard(scenario, start.raised, unit.id));
  for (const crisis of crises) {
    const end = (how: "access" | "withdrawn" | "war"): void => {
      outcomes.push({ crisis, how, kind: "crisis-ended" });
    };
    if (!there(crisis, crisis.holder) || !there(crisis, crisis.other)) end("withdrawn");
    else if (hasMilitaryAccess(board, crisis.holder, crisis.other, crisis.territoryId)) end("access");
    else if (atWar(diplomacyOf(board), crisis.holder, crisis.other)) end("war");
    else if (turn >= crisis.deadlineTurn) {
      const war = declareWar(board, crisis.other, crisis.holder, turn);
      board = war.board;
      outcomes.push(...war.outcomes);
      breaches.push(...war.breaches);
      ledger.note({ change: 0, from: crisis.other, kind: "war", to: crisis.holder, turn });
      end("war");
    } else kept.push(crisis);
  }
  const saved = ledger.close();
  const settled = diplomacyOf(board);
  const rest = Object.fromEntries(Object.entries(settled).filter(([name]) => name !== "trust" && name !== "crises")) as unknown as DiplomacyState;
  const systems = withDiplomacy(draft.systems, { ...rest, ...(kept.length === 0 ? {} : { crises: kept }), ...(saved === undefined ? {} : { trust: saved }) });
  const scratch = breaches.length === 0 ? draft.scratch : {
    ...draft.scratch,
    diplomacy: { ...draft.scratch.diplomacy, breaches: [...(draft.scratch.diplomacy?.breaches ?? []), ...breaches], handed: draft.scratch.diplomacy?.handed ?? [] }
  };
  return { ...draft, events: [...draft.events, ...outcomes], scratch, systems };
}
