import type { Socket } from "socket.io";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const verifyWs = vi.fn();
const verifyApi = vi.fn();
const registerSocketHandlers = vi.fn();
const consumeSocketTicket = vi.fn();

vi.mock("./resource-authenticator.js", () => ({
  verifyWsResourceToken: (...a: unknown[]) => verifyWs(...a),
  verifyBidApiPrivilegeToken: (...a: unknown[]) => verifyApi(...a),
}));
vi.mock("./handlers/register-handlers.js", () => ({
  consumeSocketTicket: (...a: unknown[]) => consumeSocketTicket(...a),
  registerSocketHandlers: (...a: unknown[]) => registerSocketHandlers(...a),
}));

import { authenticateHandshake, onSocketConnection } from "./handshake.js";

const NOW = Date.parse("2026-01-01T00:00:00Z");

function jwt(expSeconds: number): string {
  return `h.${Buffer.from(JSON.stringify({ exp: expSeconds })).toString("base64url")}.s`;
}

function fakeSocket(auth: Record<string, unknown> = {}, data: Record<string, unknown> = {}) {
  const socket = {
    data,
    handshake: { auth, headers: {} },
    emit: vi.fn(),
    disconnect: vi.fn(),
    once: vi.fn(),
  };
  return { socket: socket as unknown as Socket, raw: socket };
}

const deps = () => ({
  ticketStore: { getdel: vi.fn() },
  issuer: "https://auth.example",
  jwksUrl: "https://auth.example/jwks",
  bindIdentity: vi.fn(async () => undefined),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  consumeSocketTicket.mockResolvedValue("anonymous");
});
afterEach(() => vi.useRealTimers());

describe("authenticateHandshake", () => {
  it("records the bearer token's verified expiry on the socket", async () => {
    verifyWs.mockResolvedValue({ subject: "user-1", sid: "s1", expiresAtMs: NOW + 90_000 });
    const { socket, raw } = fakeSocket({ token: "bearer" });
    const d = deps();
    await expect(authenticateHandshake(socket, d)).resolves.toBeNull();
    expect(raw.data.authExpiresAt).toBe(NOW + 90_000);
    expect(raw.data.authSubject).toBe("user-1");
    expect(d.bindIdentity).toHaveBeenCalledWith(socket, { subject: "user-1", sid: "s1" });
  });

  it("refuses an unverifiable bearer token and a mismatched privilege token", async () => {
    verifyWs.mockResolvedValueOnce(null);
    await expect(authenticateHandshake(fakeSocket({ token: "x" }).socket, deps())).resolves.toEqual(
      new Error("invalid_ws_resource_token"),
    );
    verifyWs.mockResolvedValueOnce({ subject: "user-1" });
    verifyApi.mockResolvedValueOnce({ subject: "user-2" });
    await expect(
      authenticateHandshake(fakeSocket({ token: "x", apiToken: "y" }).socket, deps()),
    ).resolves.toEqual(new Error("invalid_ws_privilege_token"));
  });

  it("refuses an invalid ticket and leaves anonymous sockets unbound", async () => {
    consumeSocketTicket.mockResolvedValueOnce("invalid");
    await expect(authenticateHandshake(fakeSocket().socket, deps())).resolves.toEqual(
      new Error("invalid_ws_ticket"),
    );
    const d = deps();
    await expect(authenticateHandshake(fakeSocket().socket, d)).resolves.toBeNull();
    expect(d.bindIdentity).not.toHaveBeenCalled();
  });
});

describe("onSocketConnection", () => {
  const ctx = {} as never;

  it("disconnects a bearer socket once its token expires", () => {
    const { socket, raw } = fakeSocket({}, { authSubject: "u", authExpiresAt: NOW + 30_000 });
    onSocketConnection(socket, ctx);
    expect(registerSocketHandlers).toHaveBeenCalledWith(socket, ctx);
    vi.advanceTimersByTime(29_000);
    expect(raw.disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(raw.emit).toHaveBeenCalledWith("auth_expired");
    expect(raw.disconnect).toHaveBeenCalledWith(true);
  });

  it("closes a ticket socket at its privilege token's expiry", () => {
    const { socket, raw } = fakeSocket(
      {},
      { authSubject: "u", privilegeToken: jwt(NOW / 1000 + 45) },
    );
    onSocketConnection(socket, ctx);
    vi.advanceTimersByTime(46_000);
    expect(raw.disconnect).toHaveBeenCalledWith(true);
  });

  it("leaves an anonymous socket open", () => {
    const { socket, raw } = fakeSocket();
    onSocketConnection(socket, ctx);
    vi.advanceTimersByTime(60 * 60_000);
    expect(raw.disconnect).not.toHaveBeenCalled();
  });
});
