import { AuthSessionProvider } from "@/lib/auth/auth-session-provider";
import type { SessionUser } from "@/lib/data/contracts";
import { resolveSocketHandshakeAuth } from "@/lib/socket-auth.client";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/http/auth-session.client", () => ({
  fetchBffSessionAnswer: async () => ({ kind: "signed-out" }),
}));
vi.mock("@/lib/legal-entity/client-acting-context", () => ({
  clearClientActingLegalEntityId: () => undefined,
}));

const fetchMock = vi.fn();
const signedIn = { id: "u1" } as SessionUser;

function mount(serverUser: SessionUser | null, authCookiePresent: boolean) {
  render(
    <AuthSessionProvider serverUser={serverUser} authCookiePresent={authCookiePresent}>
      <span>page</span>
    </AuthSessionProvider>,
  );
}

describe("AuthSessionProvider live-update tickets", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ticket: "t-1" }) });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for no ticket with no cookie and no user", async () => {
    mount(null, false);
    await expect(resolveSocketHandshakeAuth()).resolves.toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for a ticket when a session cookie is present", async () => {
    mount(null, true);
    await expect(resolveSocketHandshakeAuth()).resolves.toEqual({ ticket: "t-1" });
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/ws-ticket", expect.anything());
  });

  it("asks for a ticket when a user is present without a cookie", async () => {
    mount(signedIn, false);
    await expect(resolveSocketHandshakeAuth()).resolves.toEqual({ ticket: "t-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
