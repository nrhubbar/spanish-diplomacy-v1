import { openChannel } from "../nav";

interface Wanted {
  readonly channel: string;
  readonly gameId: string;
  /** How many more times the conversation may look for the message (it may not be in the log yet). */
  readonly looks: number;
  readonly id: string;
  readonly seat: string;
}

/** The message a host asked to be shown, until it has been shown, looked for twice in vain, or the list is back. */
let wanted: Wanted | undefined;

/** Opens a conversation and asks it to scroll to a message, for this game and seat only. */
export function jumpTo(channel: string, id: string, gameId: string, seat: string): void {
  wanted = { channel, gameId, id, looks: 2, seat };
  openChannel(channel);
}

/** The message to show in this conversation, if it was asked for here, in this game and by this seat. */
export function wantedIn(channel: string, gameId: string, seat: string): string | undefined {
  return wanted?.channel === channel && wanted.gameId === gameId && wanted.seat === seat ? wanted.id : undefined;
}

/** The message was shown. */
export function shown(): void { wanted = undefined; }

/** The message was not in the log this time: one more look when the log changes, then give up. */
export function missed(): void {
  if (wanted !== undefined) wanted = wanted.looks <= 1 ? undefined : { ...wanted, looks: wanted.looks - 1 };
}

/** Back on the list (or anywhere that is not the conversation): nothing is wanted any more. */
export const forgetJump = (): void => { wanted = undefined; };
