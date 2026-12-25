"use client";

import { trackQuickLookEnrichmentMs } from "@/lib/analytics/events";
import { recordRecentlyViewedLot } from "@/lib/marketing/recently-viewed-lots";
import { useEffect, useState } from "react";
import { emitQuickLookOpen } from "./lot-quick-look-analytics";
import type { LotQuickLookVM } from "./types";

type UseLotQuickLookEnrichmentInput = {
  activeVm: LotQuickLookVM | undefined;
  deckSourceLabel: string | undefined;
};

export function useLotQuickLookEnrichment({
  activeVm,
  deckSourceLabel,
}: UseLotQuickLookEnrichmentInput) {
  const [displayVm, setDisplayVm] = useState<LotQuickLookVM | null>(null);
  const [enriching, setEnriching] = useState(false);
  const [enrichmentAnnounce, setEnrichmentAnnounce] = useState("");

  useEffect(() => {
    if (!activeVm) {
      setDisplayVm(null);
      return;
    }
    setDisplayVm(activeVm);
    emitQuickLookOpen(activeVm.id, deckSourceLabel);
    recordRecentlyViewedLot({
      id: activeVm.id,
      href: activeVm.href,
      title: activeVm.title,
    });

    let cancelled = false;
    setEnriching(true);
    setEnrichmentAnnounce("");
    const started = performance.now();
    // The fetcher (lot parse, artist read) loads when a quick look opens, so a page that only
    // shows lot cards does not carry it.
    void import("./fetch-lot-quick-look-enrichment.client")
      .then(async (m) => ({ m, enrichment: await m.fetchLotQuickLookEnrichment(activeVm.id) }))
      .then(({ m, enrichment }) => {
        if (cancelled) return;
        setDisplayVm((prev) => (prev ? m.mergeLotQuickLookEnrichment(prev, enrichment) : prev));
        setEnriching(false);
        trackQuickLookEnrichmentMs({
          lotId: activeVm.id,
          ms: Math.round(performance.now() - started),
        });
        if (enrichment?.medium || enrichment?.images?.length) {
          setEnrichmentAnnounce("Additional lot details loaded.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeVm, deckSourceLabel]);

  return { displayVm, enriching, enrichmentAnnounce };
}
