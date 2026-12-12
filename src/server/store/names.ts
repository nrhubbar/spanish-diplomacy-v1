/**
 * What two display names are compared by, so names are unique ignoring case, spaces and hyphens
 * ("Ana Lopez", "Ana-Lopez", "AnaLopez"). Both stores keep a name under this key. It lives with the
 * stores rather than with the name rules (`src/main/game/names.ts`), so the socket and authorizer
 * bundles, which reach the store, carry none of the game's code.
 */
export const nameKey = (name: string): string => name.toLowerCase().replace(/[ -]/gu, "");
