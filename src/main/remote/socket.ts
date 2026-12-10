/**
 * The socket as the client sees it: a small port, so tests give it a fake and the socket card's
 * server stands behind the real one. The token is a query value (browsers cannot set socket
 * headers); never log the address.
 */
export interface SocketHandlers {
  readonly onClose: () => void;
  readonly onMessage: (text: string) => void;
  readonly onOpen: () => void;
}
export interface SocketConnection {
  readonly close: () => void;
  readonly send: (text: string) => void;
}
export type SocketFactory = (address: string, handlers: SocketHandlers) => SocketConnection;

export const browserSocket: SocketFactory = (address, handlers) => {
  const socket = new WebSocket(address);
  socket.addEventListener("open", handlers.onOpen);
  socket.addEventListener("message", (event: MessageEvent) => {
    if (typeof event.data === "string") handlers.onMessage(event.data);
  });
  socket.addEventListener("close", handlers.onClose);
  socket.addEventListener("error", () => {
    socket.close();
  });
  return {
    close: () => {
      socket.close();
    },
    send: (text) => {
      socket.send(text);
    }
  };
};

export const socketAddress = (socketUrl: string, token: string): string => {
  const url = new URL(socketUrl);
  url.searchParams.set("token", token);
  return url.toString();
};
