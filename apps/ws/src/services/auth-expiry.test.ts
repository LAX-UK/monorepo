import type { Socket } from "socket.io";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_EXPIRED_EVENT, armAuthExpiry, isAuthExpired, tokenExpiryMs } from "./auth-expiry.js";

const NOW = Date.parse("2026-01-01T00:00:00Z");

function jwt(expSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ exp: expSeconds })).toString("base64url");
  return `h.${body}.s`;
}

function fakeSocket(data: Record<string, unknown>) {
  const disconnectHandlers: Array<() => void> = [];
  const socket = {
    data,
    emit: vi.fn(),
    disconnect: vi.fn(),
    once: vi.fn((event: string, handler: () => void) => {
      if (event === "disconnect") disconnectHandlers.push(handler);
    }),
  };
  return { socket: socket as unknown as Socket, raw: socket, disconnectHandlers };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("tokenExpiryMs", () => {
  it("reads exp in milliseconds and returns null for anything unreadable", () => {
    expect(tokenExpiryMs(jwt(1_000))).toBe(1_000_000);
    expect(tokenExpiryMs("not-a-jwt")).toBeNull();
    expect(tokenExpiryMs("a.%%%.c")).toBeNull();
  });
});

describe("armAuthExpiry", () => {
  it("closes a ticket socket when its privilege token expires, telling the client first", () => {
    const { raw, socket } = fakeSocket({
      authSubject: "user-1",
      privilegeToken: jwt(NOW / 1000 + 60),
    });
    armAuthExpiry(socket);
    vi.advanceTimersByTime(59_000);
    expect(raw.disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_500);
    expect(raw.emit).toHaveBeenCalledWith(AUTH_EXPIRED_EVENT);
    expect(raw.disconnect).toHaveBeenCalledWith(true);
  });

  it("closes a bearer socket at the verified token expiry", () => {
    const { raw, socket } = fakeSocket({ authSubject: "user-1", authExpiresAt: NOW + 30_000 });
    armAuthExpiry(socket);
    vi.advanceTimersByTime(30_001);
    expect(raw.disconnect).toHaveBeenCalledWith(true);
  });

  it("uses the earlier of the two expiries", () => {
    const { raw, socket } = fakeSocket({
      authSubject: "user-1",
      authExpiresAt: NOW + 600_000,
      privilegeToken: jwt(NOW / 1000 + 10),
    });
    armAuthExpiry(socket);
    vi.advanceTimersByTime(10_500);
    expect(raw.disconnect).toHaveBeenCalled();
  });

  it("bounds a socket whose credentials carry no readable expiry", () => {
    const { raw, socket } = fakeSocket({ authSubject: "user-1", privilegeToken: "opaque" });
    armAuthExpiry(socket);
    vi.advanceTimersByTime(14 * 60_000);
    expect(raw.disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(61_000);
    expect(raw.disconnect).toHaveBeenCalled();
  });

  it("never closes an anonymous socket", () => {
    const { raw, socket } = fakeSocket({});
    armAuthExpiry(socket);
    vi.advanceTimersByTime(24 * 3_600_000);
    expect(raw.disconnect).not.toHaveBeenCalled();
  });

  it("stops the timer when the socket disconnects first", () => {
    const { raw, socket, disconnectHandlers } = fakeSocket({
      authSubject: "user-1",
      authExpiresAt: NOW + 1_000,
    });
    armAuthExpiry(socket);
    for (const handler of disconnectHandlers) handler();
    vi.advanceTimersByTime(5_000);
    expect(raw.disconnect).not.toHaveBeenCalled();
  });
});

describe("isAuthExpired", () => {
  it("is true only once the recorded expiry has passed", () => {
    expect(isAuthExpired(fakeSocket({}).socket)).toBe(false);
    expect(isAuthExpired(fakeSocket({ authExpiresAt: NOW + 1 }).socket)).toBe(false);
    expect(isAuthExpired(fakeSocket({ authExpiresAt: NOW }).socket)).toBe(true);
  });
});
