import { type JSX, useMemo } from "react";
import { PushButton } from "../../pwa/PushButton";
import type { Remote } from "../../remote";
import { pushSender } from "./push";

/**
 * The lobby's place for "Turn notifications on": under the seats and the Start button, where a
 * player waiting for others looks next. Online screens only; the button asks for nothing until tapped.
 */
export function NotifySlot({ remote }: { readonly remote: Remote }): JSX.Element {
  const sender = useMemo(() => pushSender(remote), [remote]);
  return (
    <div className="online-notify-slot" data-slot="notify">
      <PushButton sender={sender} variant="start" />
    </div>
  );
}
