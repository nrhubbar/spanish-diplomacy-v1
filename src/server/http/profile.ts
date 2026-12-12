import type { ParsedRequest } from "./request";
import { cleanName } from "../../main/game/names";
import { isBlockedName } from "../app/nameBlocklist";
import { ok, refuse } from "./reply";
import type { Caller, Deps, Reply } from "./types";

/**
 * The caller's own profile: the display name other players see in chat, the lobby, the games list
 * and the turn report. The caller is the token's player; no body names another person.
 */

export async function getProfile(deps: Deps, caller: Caller): Promise<Reply> {
  const name = (await deps.store.getNames([caller.playerId]))[caller.playerId];
  return ok(name === undefined ? {} : { name });
}

/**
 * Sets the name, which frees the old one. Refusals: `name-invalid` (the rules of `names.ts`),
 * `name-blocked` (a word on the blocklist) and `name-taken` (held by someone else, ignoring case).
 */
export async function setName(deps: Deps, caller: Caller, body: ParsedRequest<"SetName">): Promise<Reply> {
  const name = cleanName(body.name);
  if (name === undefined) return refuse("name-invalid");
  if (isBlockedName(name)) return refuse("name-blocked");
  const saved = await deps.store.setName(caller.playerId, name, deps.now());
  if (saved.ok) return ok({ name });
  return refuse(saved.reason === "name-taken" ? "name-taken" : "busy");
}
