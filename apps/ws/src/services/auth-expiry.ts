import type { Socket } from "socket.io";

/**
 * Event sent just before the server closes a socket whose credentials ran out. It is the contract
 * for bearer (`ws-mobile`) clients, which should fetch a fresh token and reconnect. The web client
 * does not listen: it reconnects on the `io server disconnect` reason.
 */
export const AUTH_EXPIRED_EVENT = "auth_expired";

/** Bound for a socket whose credentials carry no readable expiry: the access-token lifetime. */
const FALLBACK_LIFETIME_MS = 15 * 60_000;
/** `setTimeout` cannot wait longer than a signed 32-bit number of milliseconds. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Reads `exp` (epoch ms) from a JWT payload without verifying it; `null` when unreadable. */
export function tokenExpiryMs(token: string): number | null {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    return typeof payload?.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * When this socket's credentials end: the earliest of the verified handshake token's expiry and
 * the API privilege token's expiry. Unverified decoding is safe here because it can only shorten
 * the socket's life: the API verifies that token on every use.
 */
export function resolveAuthExpiryMs(socket: Socket, now = Date.now()): number | null {
  if (typeof socket.data.authSubject !== "string") return null;
  const candidates: number[] = [];
  if (typeof socket.data.authExpiresAt === "number") candidates.push(socket.data.authExpiresAt);
  if (typeof socket.data.privilegeToken === "string") {
    const exp = tokenExpiryMs(socket.data.privilegeToken);
    if (exp !== null) candidates.push(exp);
  }
  return candidates.length > 0 ? Math.min(...candidates) : now + FALLBACK_LIFETIME_MS;
}

/** True once an authenticated socket's credentials have expired. */
export function isAuthExpired(socket: Socket, now = Date.now()): boolean {
  const at = socket.data.authExpiresAt;
  return typeof at === "number" && at <= now;
}

/**
 * Closes an authenticated socket when its credentials expire, so it cannot keep its `user:`
 * room or privileges past the token. The client is told first and reconnects with a fresh
 * ticket or token; anonymous sockets are untouched.
 */
export function armAuthExpiry(socket: Socket): void {
  const expiresAt = resolveAuthExpiryMs(socket);
  if (expiresAt === null) return;
  socket.data.authExpiresAt = expiresAt;
  const close = () => {
    const remaining = expiresAt - Date.now();
    if (remaining > 0) {
      timer = setTimeout(close, Math.min(remaining, MAX_TIMER_MS));
      timer.unref();
      return;
    }
    socket.emit(AUTH_EXPIRED_EVENT);
    socket.disconnect(true);
  };
  let timer = setTimeout(close, Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMER_MS));
  timer.unref();
  socket.once("disconnect", () => clearTimeout(timer));
}
