import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.fn();
vi.mock("socket.io-client", () => ({ io }));
vi.mock("@/lib/socket-auth.client", () => ({ resolveSocketHandshakeAuth: vi.fn() }));

describe("createSocketConnection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    io.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function open() {
    const handlers = new Map<string, (reason: string) => void>();
    const socket = {
      on: vi.fn((event: string, handler: (reason: string) => void) => {
        handlers.set(event, handler);
      }),
      emit: vi.fn(),
      timeout: vi.fn(),
      connect: vi.fn(),
    };
    io.mockReturnValue(socket);
    return { socket, handlers };
  }

  it("reconnects with a fresh handshake after the server closes the socket (expired credentials)", async () => {
    const { socket, handlers } = open();
    const { createSocketConnection } = await import("./socket-connection");
    createSocketConnection();

    handlers.get("disconnect")?.("io server disconnect");
    expect(socket.connect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it("leaves other disconnects to Socket.IO's own reconnection", async () => {
    const { socket, handlers } = open();
    const { createSocketConnection } = await import("./socket-connection");
    createSocketConnection();

    handlers.get("disconnect")?.("transport close");
    handlers.get("disconnect")?.("io client disconnect");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(socket.connect).not.toHaveBeenCalled();
  });

  it("backs off when the server keeps closing the socket soon after it connects", async () => {
    const { socket, handlers } = open();
    const { createSocketConnection } = await import("./socket-connection");
    createSocketConnection();

    for (const expected of [250, 500, 1_000]) {
      socket.connect.mockClear();
      handlers.get("connect")?.("");
      handlers.get("disconnect")?.("io server disconnect");
      await vi.advanceTimersByTimeAsync(expected - 1);
      expect(socket.connect).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(socket.connect).toHaveBeenCalledTimes(1);
    }

    handlers.get("connect")?.("");
    await vi.advanceTimersByTimeAsync(60_000);
    socket.connect.mockClear();
    handlers.get("disconnect")?.("io server disconnect");
    await vi.advanceTimersByTimeAsync(250);
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });
});
