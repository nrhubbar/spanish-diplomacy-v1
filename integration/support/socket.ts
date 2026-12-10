import { expect } from "vitest";
import { scanForLeaks } from "./leaks";
import { socketMessage, type SocketMessage } from "./schemas";

/**
 * A WebSocket client for the push-only socket (Node's built-in `WebSocket`). It keeps every
 * message it gets, checks each against the suite's strict schema and the leak scan, and lets a
 * test wait for the next message that matches, with a timeout. It never sleeps for a fixed time.
 */
export interface Watch {
  close(): void;
  /** Every message received so far, in order. */
  readonly seen: readonly SocketMessage[];
  /** Raw frames that did not match the schema (the test run fails if there are any). */
  readonly strays: readonly string[];
  send(message: unknown): void;
  /** The next message, not yet taken, that satisfies `match`; messages skipped on the way are still in `seen`. */
  next(what: string, match?: (message: SocketMessage) => boolean, timeoutMs?: number): Promise<SocketMessage>;
}

/** Opens a connection, or rejects if the server refuses it (no token, a bad one). */
export function connect(url: string, timeoutMs = 15_000): Promise<Watch> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const seen: SocketMessage[] = [];
    const strays: string[] = [];
    let taken = 0;
    let wake: (() => void) | undefined;
    let opened = false;
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`The socket did not open within ${String(timeoutMs)} ms.`));
    }, timeoutMs);
    socket.addEventListener("message", (event) => {
      const raw = String(event.data);
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = undefined;
      }
      const checked = socketMessage.safeParse(parsed);
      expect(scanForLeaks(parsed), "a socket frame carries a secret").toEqual([]);
      if (checked.success) seen.push(checked.data);
      else strays.push(raw);
      wake?.();
    });
    socket.addEventListener("open", () => {
      opened = true;
      clearTimeout(timer);
      resolve({
        close: () => {
          socket.close();
        },
        next: (what, match = () => true, wait = 15_000) =>
          new Promise((done, fail) => {
            const stop = setTimeout(() => {
              wake = undefined;
              fail(
                new Error(
                  `No socket message for "${what}" within ${String(wait)} ms. Received: ${JSON.stringify(seen.slice(taken))}`
                )
              );
            }, wait);
            const look = (): void => {
              while (taken < seen.length) {
                const message = seen[taken++] as SocketMessage;
                if (match(message)) {
                  clearTimeout(stop);
                  wake = undefined;
                  done(message);
                  return;
                }
              }
              wake = look;
            };
            look();
          }),
        seen,
        send: (message) => {
          socket.send(typeof message === "string" ? message : JSON.stringify(message));
        },
        strays
      });
    });
    const refused = (): void => {
      clearTimeout(timer);
      if (!opened) reject(new Error("The server refused the connection."));
    };
    socket.addEventListener("error", refused);
    socket.addEventListener("close", refused);
  });
}

/** The socket address for one person: the token travels in the query string (a browser cannot set headers). */
export const socketAddress = (base: string, authorization: string): string =>
  `${base}?token=${encodeURIComponent(authorization.replace(/^Bearer /u, ""))}`;
