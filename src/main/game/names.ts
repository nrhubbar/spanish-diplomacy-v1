/**
 * A player's display name: 3 to 20 letters, digits, spaces or hyphens, trimmed, with runs of
 * spaces made one. Names are unique ignoring case, spaces and hyphens (`nameKey`, in the server's
 * stores: `src/server/store/names.ts`). The server judges every name with these functions, and the
 * client's form uses the same ones to answer before it asks.
 */

export const nameLimits = { max: 20, min: 3 } as const;

/** The name as it is kept: trimmed, with spaces collapsed; or nothing for a name that does not fit the rules. */
export function cleanName(raw: string): string | undefined {
  const name = raw.trim().replace(/ +/gu, " ");
  if (name.length < nameLimits.min || name.length > nameLimits.max) return undefined;
  return /^[A-Za-z0-9 -]+$/u.test(name) && /[A-Za-z0-9]/u.test(name) ? name : undefined;
}
