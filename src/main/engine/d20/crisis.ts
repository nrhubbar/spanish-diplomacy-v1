import { onGroundBoard } from "../units/lookup";
import { declareWar } from "../diplomacy/pacts";
import "../diplomacy/scratch";
import { diplomacyOf, withDiplomacy } from "../diplomacy/state";
import { atWar, Ledger } from "../diplomacy/trust";
import type { TurnDraft } from "../phases/draft";
import type {
  Breach,
  Crisis,
  CrisisEndedOutcome,
  DiplomacyTurnOutcome,
  FactionId,
  GameState,
  TerritoryId
} from "../types";
import { omit } from "../objects";
import { compareIds } from "../board";
import { hasMilitaryAccess, hostile, inCrisis, secretAccess, type SidesBoard, wholeHolder } from "./sides";

/** The board the battle steps read: the start, with this turn's treaties, wars and crises, and the holders its battles with several sides left. */
export function draftBoard(draft: TurnDraft): GameState & Pick<SidesBoard, "heldThisTurn"> {
  const { diplomacy } = draft.areaState;
  const rest = omit(draft.input.start, "diplomacy");
  const held = Object.fromEntries(
    [...draft.front.stories, ...draft.standingStories].flatMap((story) =>
      story.holder === undefined ? [] : [[story.territoryId, story.holder.factionId]]
    )
  );
  return {
    ...rest,
    ...(diplomacy === undefined ? {} : { diplomacy }),
    ...(Object.keys(held).length === 0 ? {} : { heldThisTurn: held })
  };
}

/**
 * The crises the territory battles began are opened: kept in the public `diplomacy.crises`, and
 * reported. A pair already in a crisis at that place keeps its first deadline.
 */
export function openCrises(draft: TurnDraft, crises: readonly Crisis[]): TurnDraft {
  if (crises.length === 0) return draft;
  const before = diplomacyOf(draft.areaState);
  const open: Crisis[] = [...(before.crises ?? [])];
  const outcomes: DiplomacyTurnOutcome[] = [];
  for (const crisis of crises) {
    const known = open.some(
      (entry) =>
        entry.territoryId === crisis.territoryId &&
        ((entry.holder === crisis.holder && entry.other === crisis.other) ||
          (entry.holder === crisis.other && entry.other === crisis.holder))
    );
    if (known) continue;
    open.push(crisis);
    outcomes.push({ crisis, kind: "crisis-started" });
  }
  return {
    ...draft,
    events: [...draft.events, ...outcomes],
    areaState: withDiplomacy(draft.areaState, { ...before, crises: open })
  };
}

/**
 * Each open crisis, before the standing battles: settled when the holder has granted the other
 * Military Access there (a treaty signed this turn counts), or when one side has no ground army
 * left there (it moved them all out, or lost them; a crisis a hand-over began lasts while its holder holds the place whole, units or not); ended when the two are already at war. At its
 * deadline turn, unsettled, the two sides go to war by the same path as a declaration (their
 * treaties end, and the side that stayed without access leaves the pacts they share, a breach
 * charged at the income step), and they fight there in this turn's standing battle.
 */
export function settleCrises(draft: TurnDraft): TurnDraft {
  const rules = draft.input.scenario.diplomacy;
  const crises = diplomacyOf(draft.areaState).crises ?? [];
  if (rules === undefined || crises.length === 0) return draft;
  const { scenario, start } = draft.input;
  const turn = start.turnNumber;
  let board = draftBoard(draft);
  const ledger = new Ledger(rules.trust, diplomacyOf(board).trust);
  const outcomes: DiplomacyTurnOutcome[] = [];
  const breaches: Breach[] = [];
  const kept: Crisis[] = [];
  const there = (crisis: Crisis, factionId: FactionId): boolean =>
    Object.values(draft.armies).some(
      (unit) =>
        unit.factionId === factionId &&
        unit.territoryId === crisis.territoryId &&
        onGroundBoard(scenario, start.raised, unit.id)
    );
  for (const crisis of crises) {
    const end = (how: CrisisEndedOutcome["how"]): void => {
      outcomes.push({ crisis, how, kind: "crisis-ended" });
    };
    // A hand-over makes the receiver holder of ground it has not entered: it needs no units there. Any other crisis ends when the holder has none.
    const holds =
      there(crisis, crisis.holder) ||
      (crisis.cause === "hand-over" && wholeHolder(scenario, board, crisis.territoryId, [crisis.holder]) !== undefined);
    if (!holds || !there(crisis, crisis.other)) end("withdrawn");
    else if (hasMilitaryAccess(board, crisis.holder, crisis.other))
      end(secretAccess(board, crisis.holder, crisis.other) ? "settled" : "access");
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
  const rest = omit(settled, "trust", "crises");
  const areaState = withDiplomacy(draft.areaState, {
    ...rest,
    ...(kept.length === 0 ? {} : { crises: kept }),
    ...(saved === undefined ? {} : { trust: saved })
  });
  const scratch =
    breaches.length === 0
      ? draft.scratch
      : {
          ...draft.scratch,
          diplomacy: {
            ...draft.scratch.diplomacy,
            breaches: [...(draft.scratch.diplomacy?.breaches ?? []), ...breaches],
            handed: draft.scratch.diplomacy?.handed ?? []
          }
        };
  return { ...draft, events: [...draft.events, ...outcomes], scratch, areaState };
}

/**
 * Each place, before the standing battles: a side standing beside the place's holder, not at war
 * with it, without Military Access from it and not already in a crisis with it there, is in a
 * crisis with it from now, with the scenario's deadline. This is how a guest's stay ends when its
 * access does (the treaty ran out or was taken back), or when its host lost the place to a side it
 * is not at war with. Beside a holder it is at war with, it simply contests the place. The holder
 * is the side this turn's battle left holding it, else the side holding it whole.
 */
export function openUninvited(draft: TurnDraft): TurnDraft {
  const rules = draft.input.scenario.diplomacy;
  if (rules === undefined) return draft;
  const { scenario, start } = draft.input;
  const board = draftBoard(draft);
  const turn = start.turnNumber;
  const places = new Map<TerritoryId, Set<FactionId>>();
  for (const unit of Object.values(draft.armies)) {
    if (onGroundBoard(scenario, start.raised, unit.id))
      places.set(unit.territoryId, (places.get(unit.territoryId) ?? new Set()).add(unit.factionId));
  }
  const found: Crisis[] = [];
  for (const [territoryId, sides] of [...places].sort(([left], [right]) => compareIds(left, right))) {
    if (sides.size < 2) continue;
    const present = [...sides].sort(compareIds);
    const held = board.heldThisTurn?.[territoryId];
    const holder = held !== undefined && sides.has(held) ? held : wholeHolder(scenario, board, territoryId, present);
    if (holder === undefined) continue;
    for (const other of present) {
      if (
        other === holder ||
        hostile(scenario, board, other, holder) ||
        hasMilitaryAccess(board, holder, other) ||
        inCrisis(board, territoryId, holder, other) !== undefined
      )
        continue;
      found.push({ deadlineTurn: turn + rules.crisisTurns, holder, other, territoryId, turn });
    }
  }
  return openCrises(draft, found);
}
