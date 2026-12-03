"use client";

import { AuthSessionContext } from "@/lib/auth/auth-session-provider";
import { type ReactNode, createContext, useContext, useState } from "react";
import { type WatchlistStore, createWatchlistStore } from "./watchlist-store";

const WatchlistStoreContext = createContext<WatchlistStore | null>(null);

/**
 * One watchlist store for the visit, so every heart and Watch button for a lot agrees. Mounted
 * once in the marketing layout. Signing out does not always reload the page (`useLogout` may move
 * on in place), so the store belongs to the person signed in: another person, or none, starts an
 * empty one and never sees what the last one saved.
 */
export function WatchlistStoreProvider({ children }: { children: ReactNode }) {
  const userId = useContext(AuthSessionContext)?.user?.id ?? null;
  const [scope, setScope] = useState(() => ({ userId, store: createWatchlistStore() }));
  // Replaced while rendering, not in an effect: React renders again before committing, so the
  // last person's store is never drawn for the next.
  if (scope.userId !== userId) setScope({ userId, store: createWatchlistStore() });
  return (
    <WatchlistStoreContext.Provider value={scope.store}>{children}</WatchlistStoreContext.Provider>
  );
}

/** The visit's store; a control drawn outside the provider keeps a store of its own. */
export function useWatchlistStore(): WatchlistStore {
  const shared = useContext(WatchlistStoreContext);
  const [own] = useState(() => shared ?? createWatchlistStore());
  return shared ?? own;
}
