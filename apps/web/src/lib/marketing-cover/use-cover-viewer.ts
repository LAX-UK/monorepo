"use client";

import type { BidCoverViewer } from "@/lib/marketing-cover/bid-cover.adapter";
import { fetchCoverViewer } from "@/lib/marketing-cover/cover-viewer.client";
import { useEffect, useState } from "react";

/**
 * Where the signed-in person stands with a sale, read once the page is on screen so the public
 * page stays the same for everyone. Without a sale id, or when signed out, it stays anonymous.
 */
export function useCoverViewer(saleId: string | null, signedIn: boolean): BidCoverViewer {
  const [viewer, setViewer] = useState<BidCoverViewer>("anonymous");
  useEffect(() => {
    if (!signedIn || !saleId) return;
    const controller = new AbortController();
    void fetchCoverViewer(saleId, controller.signal).then((next) => {
      if (!controller.signal.aborted) setViewer(next);
    });
    return () => controller.abort();
  }, [saleId, signedIn]);
  return viewer;
}
