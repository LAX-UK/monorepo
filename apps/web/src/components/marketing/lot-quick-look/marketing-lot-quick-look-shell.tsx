"use client";

import { WatchlistStoreProvider } from "@/lib/watchlist/watchlist-store-context";
import { type ReactNode, useState } from "react";
import { LotQuickLookProvider, useLotQuickLook } from "./lot-quick-look-context";
import { LazyLotQuickLookDialog } from "./lot-quick-look-dialog.lazy";

/**
 * Mounts the dialog once a quick look has been opened, and keeps it mounted afterwards so it can
 * play its closing motion and open again without a second fetch.
 */
function QuickLookDialogMount() {
  const { session } = useLotQuickLook();
  const [requested, setRequested] = useState(false);
  // Latched while rendering (React's "storing information from previous renders"), not in an
  // effect: React re-renders before committing, so the dialog mounts with the first open.
  if (session && !requested) setRequested(true);
  return requested ? <LazyLotQuickLookDialog /> : null;
}

/**
 * Mount once in the marketing layout — provides quick-look context + dialog portal, and the
 * visit's watchlist store every heart and Watch button on these pages shares.
 */
export function MarketingLotQuickLookShell({ children }: { children: ReactNode }) {
  return (
    <WatchlistStoreProvider>
      <LotQuickLookProvider>
        {children}
        <QuickLookDialogMount />
      </LotQuickLookProvider>
    </WatchlistStoreProvider>
  );
}
