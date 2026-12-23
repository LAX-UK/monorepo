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
  // after a server-initiated close. Reconnect shortly after: the handshake fetches a fresh ticket
  // and `keepRooms` rejoins the rooms, so live bidding carries on. A signed-out visitor gets an
  // anonymous connection. A close soon after connecting (for example a server clock running ahead
  // of the cached token's expiry) backs off exponentially instead of looping.
  let connectedAt = 0;
  let quickCloses = 0;
  socket.on("connect", () => {
    connectedAt = Date.now();
  });
  socket.on("disconnect", (reason) => {
    if (reason !== "io server disconnect") return;
    quickCloses = Date.now() - connectedAt < QUICK_CLOSE_MS ? quickCloses + 1 : 0;
    const delay = Math.min(
      RECONNECT_AFTER_SERVER_CLOSE_MS * 2 ** Math.max(quickCloses - 1, 0),
      MAX_RECONNECT_DELAY_MS,
    );
    setTimeout(() => socket.connect(), delay);
  });
  return socket;
}

const RECONNECT_AFTER_SERVER_CLOSE_MS = 250;
const MAX_RECONNECT_DELAY_MS = 30_000;
/** A connection closed by the server within this long of connecting counts as a quick close. */
const QUICK_CLOSE_MS = 5_000;
