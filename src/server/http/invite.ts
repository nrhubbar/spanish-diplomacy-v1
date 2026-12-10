/** No I, O, 0 or 1: people type these from a phone screen or read them aloud. 32 symbols, so one byte gives one symbol with no bias. */
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const inviteLength = 8;

/** Eight symbols from the bytes: 40 bits, so guessing one is hopeless at the API's rate limit. */
export function inviteCodeFrom(bytes: Uint8Array): string {
  return Array.from(bytes.slice(0, inviteLength), (byte) => alphabet[byte % alphabet.length]).join("");
}

/** What a person typed, as the stored form: no case, spaces or dashes. */
export const normalizeInvite = (typed: string): string => typed.toUpperCase().replaceAll(/[^A-Z0-9]/gu, "");

export const isInviteCode = (text: string): boolean =>
  text.length === inviteLength && text.split("").every((char) => alphabet.includes(char));
