import { beforeEach, describe, expect, it, vi } from "vitest";

const SESSION_ID = "a".repeat(43);
const read = vi.fn();
const sessionUser = vi.fn();
let cookieHeader = "";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(cookieHeader ? { cookie: cookieHeader } : {}),
}));
vi.mock("@/lib/data/http/session.server", () => ({ getServerSessionUser: () => sessionUser() }));
vi.mock("./redis.server", () => ({ getBffRedis: () => ({}) }));
vi.mock("./session-store.server", () => ({
  BidBffSessionStore: class {
    read = read;
  },
}));

const { bidSessionHasEnded } = await import("./ended-session.server");

describe("bidSessionHasEnded", () => {
  beforeEach(() => {
    read.mockReset().mockResolvedValue(null);
    sessionUser.mockReset().mockResolvedValue(null);
    cookieHeader = `theme=dark; lax-bid-session=${SESSION_ID}`;
  });

  it("is true when the session behind the cookie is gone", async () => {
    await expect(bidSessionHasEnded()).resolves.toBe(true);
    expect(read).toHaveBeenCalledWith(SESSION_ID);
  });

  it("is true when a stored sign-in no longer works", async () => {
    read.mockResolvedValue({ kind: "authenticated" });
    await expect(bidSessionHasEnded()).resolves.toBe(true);
  });

  it("is false on a first visit or after signing out here", async () => {
    cookieHeader = "theme=dark";
    await expect(bidSessionHasEnded()).resolves.toBe(false);
  });

  it("is false for a sign-in that was started and left", async () => {
    read.mockResolvedValue({ kind: "pending" });
    await expect(bidSessionHasEnded()).resolves.toBe(false);
  });

  it("is false while the person is still signed in", async () => {
    sessionUser.mockResolvedValue({ id: "user" });
    await expect(bidSessionHasEnded()).resolves.toBe(false);
  });

  it("is false when the session cannot be read", async () => {
    read.mockRejectedValue(new Error("store unavailable"));
    await expect(bidSessionHasEnded()).resolves.toBe(false);
  });
});
