"use client";

import { useEffect } from "react";
import { useLotQuickLookOptional } from "./lot-quick-look-context";
import type { LotQuickLookLiveOptions } from "./types";

/**
 * Keeps an open quick look in step with its opener: the viewer read (/me) can land, the viewer
 * sign in, save a lot or lose the right to take part while the lot's quick look is open, and its
 * action and Watch follow. The context compares by value, so a re-render with equal options does
 * nothing. Every opener (card label, icon trigger) calls this.
 */
export function useSyncQuickLookOptions(lotId: string, options: LotQuickLookLiveOptions): void {
  const syncOptions = useLotQuickLookOptional()?.syncOptions;
  const { bidViewer, bidOffered, isAuthenticated, watchedLotIds } = options;
  useEffect(() => {
    syncOptions?.(lotId, {
      isAuthenticated,
      watchedLotIds,
      ...(bidViewer !== undefined ? { bidViewer } : {}),
      ...(bidOffered !== undefined ? { bidOffered } : {}),
    });
  }, [syncOptions, lotId, bidViewer, bidOffered, isAuthenticated, watchedLotIds]);
}
