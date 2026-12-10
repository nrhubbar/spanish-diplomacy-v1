import type {
  FactionId,
  GameState,
  Order,
  Scenario,
  StatedIntention,
  StatementBrokenOutcome,
  TurnOutcome
} from "../../engine/types";
import { attacksOf } from "./plan";

/**
 * After the turn resolves: was what a computer stated kept? Judged from what happened, read as the
 * engine reads a breach (`attacksOf`), never from the truth flag. A statement that did not hold
 * becomes a report line ("France told you it would not attack Spain"), whether it was a lie or a
 * change of heart: the report shows the line it said, and a lie shows as a lie only by what came after.
 *
 * Judged: "I will not attack X" (broken by an attack on X), "I will attack X" and "I will join you
 * against X" (broken by no attack on X), and "I will keep my promise to X" (broken by a broken promise
 * to X in the turn's outcomes). A "no" to a pact, a promise or a join is a refusal, not a commitment.
 */

/** Whether a promise broken is one the whole audience could see: a public breach, or one of an agreement every listener is party to. A secret breach neither adds a line nor takes one away. */
const visible = (outcome: TurnOutcome, audience: readonly FactionId[]): boolean =>
  outcome.kind === "promise-broken" &&
  (outcome.breach.secret !== true ||
    audience.every((side) => side === outcome.breach.breaker || outcome.breach.against.includes(side)));

function broken(
  entry: StatedIntention,
  audience: readonly FactionId[],
  attacked: ReadonlyMap<FactionId, number>,
  outcomes: readonly TurnOutcome[]
): boolean {
  switch (entry.intent) {
    case "attack":
      return entry.claim === "yes" ? !attacked.has(entry.side) : attacked.has(entry.side);
    case "join":
      return entry.claim === "yes" && !attacked.has(entry.side);
    case "keep":
      return (
        entry.claim === "yes" &&
        outcomes.some(
          (outcome) =>
            outcome.kind === "promise-broken" &&
            visible(outcome, audience) &&
            outcome.breach.breaker === entry.speaker &&
            outcome.breach.against.includes(entry.side)
        )
      );
    default:
      return false;
  }
}

/** Who heard a statement, as it was fixed when it was made: never read from a channel that may be gone, never widened. */
function heardBy(scenario: Scenario, entry: StatedIntention): readonly FactionId[] {
  if (entry.channelKind === "table") return scenario.factions.map((faction) => faction.id);
  return (
    entry.audience ??
    scenario.factions.map((faction) => faction.id).filter((id) => id === entry.speaker || id === entry.to)
  );
}

/** The outcomes for the statements of the turn that was just resolved. `before` is the board it began on. */
export function judgeStatements(
  scenario: Scenario,
  before: GameState,
  orders: Readonly<Partial<Record<FactionId, readonly Order[]>>>,
  outcomes: readonly TurnOutcome[]
): readonly StatementBrokenOutcome[] {
  const log = (before.chat?.log ?? []).filter((entry) => entry.turn === before.turnNumber);
  if (log.length === 0) return [];
  const attacked = new Map<FactionId, ReadonlyMap<FactionId, number>>();
  const found: StatementBrokenOutcome[] = [];
  for (const entry of log) {
    const mine = attacked.get(entry.speaker) ?? attacksOf(scenario, before, entry.speaker, orders[entry.speaker] ?? []);
    attacked.set(entry.speaker, mine);
    const audience = heardBy(scenario, entry);
    if (!broken(entry, audience, mine, outcomes)) continue;
    // One line for each statement to each audience: the same words in another channel, or to another group, are another statement.
    const duplicate = found.some(
      (other) =>
        other.speaker === entry.speaker &&
        other.to === entry.to &&
        other.intent === entry.intent &&
        other.claim === entry.claim &&
        other.side === entry.side &&
        other.channel === entry.channelKind &&
        JSON.stringify(other.audience) === JSON.stringify(audience)
    );
    if (duplicate) continue;
    found.push({
      audience,
      channel: entry.channelKind,
      claim: entry.claim,
      intent: entry.intent,
      kind: "statement-broken",
      side: entry.side,
      speaker: entry.speaker,
      stated: entry.turn,
      to: entry.to
    });
  }
  return found;
}
