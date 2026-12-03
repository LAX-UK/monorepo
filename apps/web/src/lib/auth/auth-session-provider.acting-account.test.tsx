import { AuthSessionProvider } from "@/lib/auth/auth-session-provider";
import { useAppSession } from "@/lib/auth/use-app-session";
import { useRefetchAppSession } from "@/lib/auth/use-refetch-app-session";
import type { SessionUser } from "@/lib/data/contracts";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchSession = vi.fn();
const clearActing = vi.fn();

vi.mock("@/lib/data/http/auth-session.client", () => ({
  fetchBffSessionAnswer: () => fetchSession(),
}));
vi.mock("@/lib/legal-entity/client-acting-context", () => ({
  clearClientActingLegalEntityId: () => clearActing(),
}));

const user = (id: string) => ({ id }) as SessionUser;

function renderProvider(serverUser: SessionUser | null, authCookiePresent: boolean) {
  return renderHook(() => useRefetchAppSession(), {
    wrapper: ({ children }) => (
      <AuthSessionProvider serverUser={serverUser} authCookiePresent={authCookiePresent}>
        {children}
      </AuthSessionProvider>
    ),
  });
}

beforeEach(() => {
  fetchSession.mockReset();
  clearActing.mockReset();
});

describe("AuthSessionProvider and the acting account", () => {
  it("forgets the account choice when the session ends", async () => {
    fetchSession.mockResolvedValue({ kind: "signed-out" });
    const { result } = renderProvider(user("victoria"), true);
    await act(() => result.current());
    expect(clearActing).toHaveBeenCalledOnce();
  });

  it("forgets the account choice when a different person is signed in", async () => {
    fetchSession.mockResolvedValue({ kind: "user", user: user("sam") });
    const { result } = renderProvider(user("victoria"), true);
    await act(() => result.current());
    expect(clearActing).toHaveBeenCalledOnce();
  });

  it("keeps the account choice while the same person stays signed in", async () => {
    fetchSession.mockResolvedValue({ kind: "user", user: user("victoria") });
    const { result } = renderProvider(user("victoria"), true);
    await act(() => result.current());
    expect(clearActing).not.toHaveBeenCalled();
  });

  it("keeps the account choice when the session read fails (5xx, 429)", async () => {
    fetchSession.mockResolvedValue({ kind: "unknown" });
    const { result } = renderProvider(user("victoria"), true);
    await act(() => result.current());
    expect(clearActing).not.toHaveBeenCalled();
  });

  it("drops a leftover choice when the server saw no session", () => {
    renderProvider(null, false);
    expect(clearActing).toHaveBeenCalledOnce();
  });
});

describe("AuthSessionProvider when the session read fails", () => {
  function renderSession(serverUser: SessionUser | null) {
    return renderHook(() => ({ refetch: useRefetchAppSession(), session: useAppSession() }), {
      wrapper: ({ children }) => (
        <AuthSessionProvider serverUser={serverUser} authCookiePresent>
          {children}
        </AuthSessionProvider>
      ),
    });
  }

  it("keeps the signed-in person on a failed read (5xx, 429)", async () => {
    fetchSession.mockResolvedValue({ kind: "unknown" });
    const { result } = renderSession(user("victoria"));
    await act(() => result.current.refetch());
    expect(result.current.session.user?.id).toBe("victoria");
  });

  it("still signs the person out on a real signed-out answer", async () => {
    fetchSession.mockResolvedValue({ kind: "signed-out" });
    const { result } = renderSession(user("victoria"));
    await act(() => result.current.refetch());
    expect(result.current.session.user).toBeNull();
  });
});
