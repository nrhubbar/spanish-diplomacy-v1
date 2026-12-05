// The part of `ws` that scripts/dev-server.ts uses. (`ws` is a dev dependency; its own types are the
// separate @types/ws package, which this repository does not install.)
declare module "ws" {
  import type { IncomingMessage } from "node:http";
  import type { Duplex } from "node:stream";

  export class WebSocket {
    send(data: string): void;
    terminate(): void;
    on(event: "message", listener: (data: { toString(): string }) => void): this;
    on(event: "close", listener: () => void): this;
    on(event: "error", listener: (error: Error) => void): this;
  }

  export class WebSocketServer {
    constructor(options: { maxPayload?: number; noServer: true });
    readonly clients: Set<WebSocket>;
    close(): void;
    handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, callback: (socket: WebSocket) => void): void;
  }
}
