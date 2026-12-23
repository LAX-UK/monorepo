"use client";

/**
 * Root auth session provider backed only by the Bid BFF session.
 *
 * - Seeds client state from server `SessionUser` (`GET /users/me`) when Better Auth
 *   has not resolved yet (`clientUser ?? serverUser`).
 * - Cross-tab sync: listens for our `lax-auth` signed-in / signed-out broadcasts and
 *   Better Auth's `better-auth.message` storage event (user updates).
 * - Do not call `authClient.useSession()` outside this module (enforced by lint script).
 */
import { AUTH_BROADCAST_CHANNEL, type AuthBroadcastMessage } from "@/lib/auth/auth-broadcast";
import type { SessionUser } from "@/lib/data/contracts";
import { fetchBffSessionAnswer } from "@/lib/data/http/auth-session.client";
import { clearClientActingLegalEntityId } from "@/lib/legal-entity/client-acting-context";
import { shouldForgetActingAccount } from "@/lib/legal-entity/forget-acting-account";
import { setSocketTicketsOffered } from "@/lib/socket-auth.client";
import {
  type ReactNode,
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/** Better Auth cross-tab session signal key (localStorage storage event). */
export const BETTER_AUTH_MESSAGE_STORAGE_KEY = "better-auth.message";

export type AuthSessionContextValue = {
  user: SessionUser | null;
  pending: boolean;
  refetch: (options?: { pending?: boolean }) => Promise<void>;
};

export const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({
  serverUser,
  authCookiePresent,
  children,
}: {
  serverUser: SessionUser | null;
  /** When false, SSR already confirmed a signed-out visitor — skip client pending chrome. */
  authCookiePresent: boolean;
  children: ReactNode;
}) {
  const [user, setUser] = useState<SessionUser | null>(serverUser);
  /** SSR already resolved the session when a cookie was present; avoid indefinite header skeletons. */
  const [pending, setPending] = useState(false);

  const userIdRef = useRef<string | null>(serverUser?.id ?? null);

  const refetch = useCallback(async (options?: { pending?: boolean }) => {
    const showPending = options?.pending ?? true;
    if (showPending) setPending(true);
    try {
      const answer = await fetchBffSessionAnswer();
      const next = answer.kind === "user" ? answer.user : null;
      // Only a real signed-out answer, or another person, ends the account choice: a failed
      // read (5xx, 429) says nothing about who is signed in.
      const known = answer.kind !== "unknown";
      if (known && shouldForgetActingAccount(userIdRef.current, next?.id ?? null)) {
        clearClientActingLegalEntityId();
      }
      // A failed read keeps the person the page already knows; only a real answer changes it.
      if (!known) return;
      userIdRef.current = next?.id ?? null;
      setUser(next);
    } finally {
      if (showPending) setPending(false);
    }
  }, []);

  // Before any live connection opens: a visitor with no session asks for no ticket.
  useLayoutEffect(() => {
    setSocketTicketsOffered(authCookiePresent || user != null);
  }, [authCookiePresent, user]);

  useEffect(() => {
    // The server saw no session at all (it expired, or was signed out elsewhere): drop any
    // account choice this browser still holds from it.
    if (!authCookiePresent && serverUser == null) clearClientActingLegalEntityId();
  }, [authCookiePresent, serverUser]);

  useEffect(() => {
    if (!authCookiePresent || serverUser != null) return;
    void refetch({ pending: false });
  }, [authCookiePresent, serverUser, refetch]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void refetch({ pending: false });
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [refetch]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
    bc.onmessage = (event: MessageEvent<AuthBroadcastMessage>) => {
      if (event.data?.type === "signed-in" || event.data?.type === "signed-out") {
        void refetch();
      }
    };
    return () => bc.close();
  }, [refetch]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === BETTER_AUTH_MESSAGE_STORAGE_KEY && event.newValue) {
        void refetch();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refetch]);

  const value = useMemo(() => ({ user, pending, refetch }), [user, pending, refetch]);

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}
