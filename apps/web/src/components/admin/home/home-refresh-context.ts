"use client";

import { createContext, useContext } from "react";

/** What a block's refresh tells the captions inside it. */
export type HomeRefreshState = {
  /** The page's clock, ticking while the tab is visible: figures turn stale against it. */
  now: number;
  /** The last refresh failed: the figures stay and the caption says so. */
  failed: boolean;
  /** A refresh is taking long enough to be worth saying. */
  slow: boolean;
  /** Asks the block's source again now. */
  retry: () => void;
};

const HomeRefreshContext = createContext<HomeRefreshState | null>(null);

export const HomeRefreshProvider = HomeRefreshContext.Provider;

/** The refresh state of the block this is drawn in, or null outside a refreshing block. */
export function useHomeRefreshState(): HomeRefreshState | null {
  return useContext(HomeRefreshContext);
}
