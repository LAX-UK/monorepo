import { resolveSocketHandshakeAuth } from "@/lib/socket-auth.client";
import { keepRooms } from "@/lib/socket-rooms";
import { type Socket, io } from "socket.io-client";

/**
 * Opens the Socket.IO connection. Loaded on demand by `getSocket()` in `socket.ts`, so the client
 * library is a separate chunk and not part of any page's first scripts.
 */
export function createSocketConnection(): Socket {
  const url = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:3002";
  const socket = keepRooms(
    io(url, {
      // WebSocket-only: DO App Platform has no sticky sessions across ws replicas.
      transports: ["websocket"],
      // Authentication is the one-time BFF ticket below; never send browser cookies to WS.
      withCredentials: false,
      auth: (cb) => {
        void resolveSocketHandshakeAuth().then(cb);
      },
    }),
  );
  // The server closes a socket when its credentials expire, and Socket.IO does not reconnect
  // after a server-initiated close. Reconnect at once: the handshake fetches a fresh ticket and
  // `keepRooms` rejoins the rooms, so live bidding carries on. A signed-out visitor gets an
  // anonymous connection. The pause keeps a repeated close from becoming a tight loop.
  socket.on("disconnect", (reason) => {
    if (reason === "io server disconnect")
      setTimeout(() => socket.connect(), RECONNECT_AFTER_SERVER_CLOSE_MS);
  });
  return socket;
}

const RECONNECT_AFTER_SERVER_CLOSE_MS = 250;
