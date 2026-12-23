import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchSocketTicket,
  resolveSocketHandshakeAuth,
  setSocketTicketsOffered,
} from "./socket-auth.client";

describe("fetchSocketTicket", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null on server", async () => {
    await expect(fetchSocketTicket()).resolves.toBeNull();
  });

  it("returns an opaque ticket from the same-origin BFF", async () => {
    vi.stubGlobal("window", {} as Window);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ ticket: "ticket-abc" }),
    });

    await expect(fetchSocketTicket()).resolves.toBe("ticket-abc");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/ws-ticket",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
  });

  it("returns null when response is not ok", async () => {
    vi.stubGlobal("window", {} as Window);
    fetchMock.mockResolvedValue({ ok: false });

    await expect(fetchSocketTicket()).resolves.toBeNull();
  });

  it("does not retry a 401 sign-out", async () => {
    vi.stubGlobal("window", {} as Window);
    fetchMock.mockResolvedValue({ ok: false, status: 401 });

    await expect(fetchSocketTicket()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a 503 and returns the ticket once the service recovers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {} as Window);
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ticket: "ticket-abc" }) });

    const result = fetchSocketTicket();
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBe("ticket-abc");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it("gives up after the retries are spent", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {} as Window);
    fetchMock.mockResolvedValue({ ok: false, status: 503 });

    const result = fetchSocketTicket();
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe("resolveSocketHandshakeAuth", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns empty auth on server without calling fetch", async () => {
    vi.stubGlobal("window", undefined);
    await expect(resolveSocketHandshakeAuth()).resolves.toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns empty auth when the BFF reports no session", async () => {
    vi.stubGlobal("window", {} as Window);
    vi.stubGlobal("document", { cookie: "lax_theme=dark" } as Document);

    fetchMock.mockResolvedValue({ ok: false });

    await expect(resolveSocketHandshakeAuth()).resolves.toEqual({});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns ticket auth when the BFF succeeds", async () => {
    vi.stubGlobal("window", {} as Window);
    vi.stubGlobal("document", {
      cookie: "",
    } as Document);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ ticket: "ticket-abc" }),
    });

    await expect(resolveSocketHandshakeAuth()).resolves.toEqual({ ticket: "ticket-abc" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks for no ticket while the page has no session", async () => {
    vi.stubGlobal("window", {} as Window);
    setSocketTicketsOffered(false);
    try {
      await expect(resolveSocketHandshakeAuth()).resolves.toEqual({});
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      setSocketTicketsOffered(true);
    }
  });
});
