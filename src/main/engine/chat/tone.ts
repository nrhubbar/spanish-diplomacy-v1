import type { ChatState, FactionId, ToneEntry, VoicesRules } from "../types";

/**
 * Being swayed, a little. A person's tone toward a computer player is counted in points: each
 * friendly or hostile message is worth `tone.step` (a little warmer or colder), and the points of
 * one speaker to one computer in one turn stop at `tone.perTurn` whatever is said, so sending more
 * messages buys nothing. A turn's points then count for the turns in `tone.fade`:
 *
 *   sway = sum over age 0, 1, 2 of fade[age] * clamp(points of that turn, -perTurn, +perTurn)
 *
 * clipped to -2 .. +2 (the scorer clips it too). With perTurn 1 and fade 1, 2/3, 1/3 the most a
 * speaker can ever have is exactly 2, after three turns of steady warmth, and it is gone three
 * turns after they stop.
 */

export const maxSway = 2;

/** The sway a speaker has with a computer on a turn, in Funds, for the treaty score's `talk` line. */
export function swayOf(
  chat: ChatState | undefined,
  rules: VoicesRules,
  to: FactionId,
  from: FactionId,
  turn: number
): number {
  if (chat?.tone === undefined) return 0;
  let sum = 0;
  for (const entry of chat.tone) {
    if (entry.to !== to || entry.from !== from) continue;
    const weight = rules.tone.fade[turn - entry.turn] ?? 0;
    sum += weight * Math.max(-rules.tone.perTurn, Math.min(rules.tone.perTurn, entry.points));
  }
  return Math.round(Math.max(-maxSway, Math.min(maxSway, sum)) * 100) / 100;
}

/** Adds `delta` points of tone from a speaker to a computer for a turn, bounded for the turn, and forgets what has faded. */
export function withTone(
  chat: ChatState,
  rules: VoicesRules,
  to: FactionId,
  from: FactionId,
  delta: number,
  turn: number
): ChatState {
  const reach = rules.tone.fade.length;
  const live = (chat.tone ?? []).filter((entry) => turn - entry.turn < reach);
  const found = live.find((entry) => entry.to === to && entry.from === from && entry.turn === turn);
  const points = Math.max(-rules.tone.perTurn, Math.min(rules.tone.perTurn, (found?.points ?? 0) + delta));
  const entry: ToneEntry = { from, points, to, turn };
  const next =
    found === undefined ? [...live, entry] : live.map((candidate) => (candidate === found ? entry : candidate));
  // Bounded per speaker: each speaker keeps its own newest `tonePerSeat` records and nobody's tone evicts another speaker's, so the whole is bounded by the seats.
  const mine = next
    .filter((entry) => entry.from === from)
    .map((entry, place) => ({ entry, place }))
    .sort((a, b) => b.entry.turn - a.entry.turn || b.place - a.place);
  const dropped = new Set(mine.slice(rules.limits.tonePerSeat).map((held) => held.entry));
  return { ...chat, tone: dropped.size === 0 ? next : next.filter((entry) => !dropped.has(entry)) };
}
