import { openChannel } from "../nav";

/** The message a host asked to be shown, until the conversation that holds it has taken it. */
let wanted: { readonly channel: string; readonly id: string } | undefined;

/** Opens a conversation and asks it to scroll to a message. */
export function jumpTo(channel: string, id: string): void {
  wanted = { channel, id };
  openChannel(channel);
}

/** The message to show in this conversation, once. */
export function takeJump(channel: string): string | undefined {
  if (wanted?.channel !== channel) return undefined;
  const { id } = wanted;
  wanted = undefined;
  return id;
}
