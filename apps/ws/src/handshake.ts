import type { Socket } from "socket.io";
import {
  type HandlerContext,
  consumeSocketTicket,
  registerSocketHandlers,
} from "./handlers/register-handlers.js";
import { verifyBidApiPrivilegeToken, verifyWsResourceToken } from "./resource-authenticator.js";
import { armAuthExpiry } from "./services/auth-expiry.js";

export type HandshakeDeps = {
  ticketStore: HandlerContext["ticketStore"];
  issuer: string;
  jwksUrl: string;
  bindIdentity: (socket: Socket, identity: { subject: string; sid?: string }) => Promise<unknown>;
};

function bearerFrom(socket: Socket): string | undefined {
  const auth = socket.handshake.auth?.token;
  if (typeof auth === "string") return auth;
  const header = socket.handshake.headers.authorization;
  return typeof header === "string" && header.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : undefined;
}

/** Authenticates a Socket.IO handshake (ticket, or bearer token); returns the refusal, if any. */
export async function authenticateHandshake(
  socket: Socket,
  deps: HandshakeDeps,
): Promise<Error | null> {
  const result = await consumeSocketTicket(socket, deps.ticketStore);
  if (result === "invalid") return new Error("invalid_ws_ticket");
  if (result === "anonymous") {
    const authToken = bearerFrom(socket);
    if (authToken) {
      const principal = await verifyWsResourceToken({
        token: authToken,
        issuer: deps.issuer,
        jwksUrl: deps.jwksUrl,
      });
      if (!principal) return new Error("invalid_ws_resource_token");
      socket.data.ticketUser = {
        id: principal.subject,
        ...(principal.sid ? { sid: principal.sid } : {}),
        role: principal.role ?? "client",
        staffRoles: principal.staffRole ? [principal.staffRole] : [],
      };
      socket.data.authSubject = principal.subject;
      socket.data.authSid = principal.sid;
      if (principal.expiresAtMs !== undefined) socket.data.authExpiresAt = principal.expiresAtMs;
      const apiToken =
        typeof socket.handshake.auth?.apiToken === "string"
          ? socket.handshake.auth.apiToken
          : undefined;
      if (apiToken) {
        const apiPrincipal = await verifyBidApiPrivilegeToken({
          token: apiToken,
          issuer: deps.issuer,
          jwksUrl: deps.jwksUrl,
        });
        if (
          !apiPrincipal ||
          apiPrincipal.subject !== principal.subject ||
          (principal.sid && apiPrincipal.sid && apiPrincipal.sid !== principal.sid)
        ) {
          return new Error("invalid_ws_privilege_token");
        }
        socket.data.privilegeToken = apiToken;
      }
    }
  }
  if (typeof socket.data.authSubject === "string") {
    await deps.bindIdentity(socket, {
      subject: socket.data.authSubject,
      ...(typeof socket.data.authSid === "string" ? { sid: socket.data.authSid } : {}),
    });
  }
  return null;
}

/** Connection step: bound the socket's life to its credentials, then register handlers. */
export function onSocketConnection(socket: Socket, ctx: HandlerContext): void {
  armAuthExpiry(socket);
  registerSocketHandlers(socket, ctx);
}
