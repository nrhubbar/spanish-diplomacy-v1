/**
 * Words a display name may not hold: plainly offensive ones, a short list. A name is checked
 * lowercased with its spaces and hyphens removed, and a word anywhere inside it counts.
 */
const blocked: readonly string[] = [
  "cunt",
  "faggot",
  "fuck",
  "nigga",
  "nigger",
  "rapist",
  "retard",
  "shit",
  "slut",
  "whore"
];

export function isBlockedName(name: string): boolean {
  const squeezed = name.toLowerCase().replace(/[ -]/gu, "");
  return blocked.some((word) => squeezed.includes(word));
}
