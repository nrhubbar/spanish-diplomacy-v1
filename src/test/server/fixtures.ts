import { CreateTableCommand, UpdateTimeToLiveCommand } from "@aws-sdk/client-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type { FactionId } from "../../main/engine/types";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import type { EntropyPort, GameId, GameRecord, PlayerId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { createTableInput, gameTable } from "../../server/store/table";
import { spainWithAir } from "../support/support";

/** The shipped 1936 scenario, as the server would load it. */
export const scenario = spainWithAir();
export const scenarioVersion = "v1";
export const ana = "ana" as PlayerId;
export const bea = "bea" as PlayerId;
export const [republic, north, south] = ["republic", "north", "south"] as FactionId[] as [
  FactionId,
  FactionId,
  FactionId
];
const computer: Seat = { kind: "computer" };

let counter = 0;
export const nextId = (): GameId =>
  `game-${String((counter += 1))}-${Math.random().toString(36).slice(2, 8)}` as GameId;
export const nextCode = (): string =>
  `CODE${String((counter += 1))}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export interface Played {
  readonly entropy: EntropyPort;
  record: GameRecord;
}

/** A new 1936 game on fixed entropy. `humans` names who holds the republic and the north (the south is the computer's). */
export function newGame(
  options: { gameId?: GameId; humans?: readonly (PlayerId | undefined)[]; seed?: number } = {}
): Played {
  const entropy = seededEntropy(options.seed ?? 4);
  const [first, second] = options.humans ?? [];
  const seat = (player: PlayerId | undefined): Seat =>
    player === undefined ? computer : { kind: "human", playerId: player };
  const record = createGame(
    scenario,
    {
      gameId: options.gameId ?? nextId(),
      scenarioVersion,
      seats: { [republic]: seat(first), [north]: seat(second), [south]: computer },
      timerMinutes: 0
    },
    0,
    entropy()
  );
  return { entropy, record };
}

/** Plays one turn of a game: computers resolve it themselves, humans each end their turn with no orders. */
export function playTurn(game: Played): GameRecord {
  let { record } = game;
  const turnNumber = record.state.turnNumber;
  const humans = [
    ...new Set(Object.values(record.seats).flatMap((seat) => (seat.kind === "human" ? [seat.playerId] : [])))
  ];
  const run = (player: PlayerId, command: Parameters<typeof applyCommand>[3]): void => {
    const result = applyCommand(scenario, record, player, command, 0, drawEntropy(game.entropy));
    if (!result.ok) throw new Error(JSON.stringify(result.refusal));
    record = result.record;
  };
  if (humans.length === 0) run(ana, { kind: "advance", turnNumber });
  for (const [factionId, seat] of Object.entries(record.seats)) {
    if (seat.kind === "human")
      run(seat.playerId, { factionId: factionId as FactionId, kind: "end-turn", orders: [], revision: 1, turnNumber });
  }
  game.record = record;
  return record;
}

/** Makes the table the way the CDK stack will, with its expiry attribute on. */
export async function makeTable(client: DynamoDBDocumentClient, tableName: string): Promise<void> {
  await client.send(new CreateTableCommand(createTableInput(tableName)));
  await client.send(
    new UpdateTimeToLiveCommand({
      TableName: tableName,
      TimeToLiveSpecification: { AttributeName: gameTable.ttlAttribute, Enabled: true }
    })
  );
}

export interface Step {
  /** The record as it was before the turn. */
  readonly before: GameRecord;
  /** What `saveGame` needs for the turn: the record at the next version, and the turn that resolved. */
  readonly next: GameRecord;
  readonly newTurns: GameRecord["turns"];
}

/** Plays a turn and shapes it for the store: one version up, whatever commands it took, and the new turns named. */
export function step(game: Played): Step {
  const before = game.record;
  const played = playTurn(game);
  const next: GameRecord = { ...played, version: before.version + 1 };
  game.record = next;
  return { before, newTurns: next.turns.slice(before.turns.length), next };
}
