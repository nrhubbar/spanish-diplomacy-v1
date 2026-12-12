import { inputEnums } from "../../api/operations";
import type { OperationInput } from "../../api/serve";
import type { FactionId } from "../../main/engine/types";
import { isOnlineTimer } from "../../main/game/clock";
import type { GameId } from "../../main/game/types";
import type { ActionName } from "./types";

/**
 * Each action's request as a handler receives it: the model's input (`model/`, generated into
 * `src/api/server`), deserialized and validated by the generated server SDK, with the ids branded.
 * Members the model does not name never arrive, so a `playerId` smuggled into a body goes nowhere:
 * the caller is the token's.
 */

type Brand<Value, Branded> = Value extends string ? Branded : Value;
type Branding<Value> = {
  readonly [Key in keyof Value]: Key extends "against" | "factionId" | "subject" | "target" | "to"
    ? Brand<Value[Key], FactionId>
    : Key extends "gameId"
      ? Brand<Value[Key], GameId>
      : Key extends "members"
        ? readonly FactionId[]
        : Value[Key];
};

/** What the server works with once the body has been read. */
export type ParsedRequest<Action extends ActionName> = Branding<OperationInput<Action>>;

/** Flags whose only value is `true` (absent means no). */
const onlyTrue: Readonly<Partial<Record<ActionName, readonly string[]>>> = {
  AssociateSeat: ["move"],
  ChatMute: ["undo"],
  EndAgreement: ["undo"],
  SetWarCase: ["drop", "undo"]
};

/**
 * The rules of a request that the model states but the generated validator does not check (closed
 * sets, whole numbers), or that Smithy cannot state (a flag that is only ever `true`, one of two
 * members, the offered timers). A request that breaks one is `malformed`, like one the validator refuses.
 */
export function fitsRules(action: ActionName, input: Readonly<Record<string, unknown>>): boolean {
  const closed: Readonly<Record<string, readonly string[]>> =
    (inputEnums as Readonly<Partial<Record<ActionName, Readonly<Record<string, readonly string[]>>>>>)[action] ?? {};
  for (const [member, value] of Object.entries(input)) {
    // Every number a request carries is a count: a turn, a revision, a version, minutes.
    if (typeof value === "number" && !Number.isSafeInteger(value)) return false;
    const values = closed[member];
    if (values !== undefined && !values.includes(String(value))) return false;
    if (onlyTrue[action]?.includes(member) === true && value !== true) return false;
  }
  if (action === "GetGame") return input["gameId"] !== undefined || input["inviteCode"] !== undefined;
  if (action === "CreateGame") return typeof input["timerMinutes"] === "number" && isOnlineTimer(input["timerMinutes"]);
  return true;
}
