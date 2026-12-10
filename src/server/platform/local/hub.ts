import type { SocketPoster } from "../../app/ports";

/**
 * An in-process stand-in for the gateway that holds WebSocket connections: the local server (or a
 * test) registers each open connection's way of sending a text frame, and the app's pushes reach
 * it through the socket port. Forgetting a connection is what makes it "gone".
 */
export interface SocketHub extends SocketPoster {
  /** Registers a connection. Frames posted to it go to `send`. */
  readonly open: (connectionId: string, send: (data: string) => void) => void;
  /** The connection is no longer there: later posts to it answer "gone". */
  readonly close: (connectionId: string) => void;
  /** How many connections are open. */
  readonly size: () => number;
}

export function createSocketHub(): SocketHub {
  const open = new Map<string, (data: string) => void>();
  return {
    close: (connectionId) => {
      open.delete(connectionId);
    },
    open: (connectionId, send) => {
      open.set(connectionId, send);
    },
    post: (connectionId, data) => {
      const send = open.get(connectionId);
      if (send === undefined) return Promise.resolve("gone");
      try {
        send(data);
        return Promise.resolve("ok");
      } catch {
        // A connection that cannot take a frame is as good as closed.
        open.delete(connectionId);
        return Promise.resolve("gone");
      }
    },
    size: () => open.size
  };
}
