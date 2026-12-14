"use client";

import { BidHeroSignal } from "@/components/layout/bid-hero-signal";
import { type BidViewerSale, withBidViewer } from "@/lib/marketing-cover/bid-cover.adapter";
import { HOME_COVER_LABEL, HOME_COVER_LINKS } from "@/lib/marketing-cover/home-cover-links";
import { useCoverViewer } from "@/lib/marketing-cover/use-cover-viewer";
import { bidCoverSrcSet } from "@/lib/media/bid-image-src-set";
import { reportImageFallback } from "@/lib/observability/report-image-fallback";
import type { CoverSlide } from "@auction/marketing-ui/cover/cover-types";
import { MarketingCover } from "@auction/marketing-ui/cover/marketing-cover";
import Link from "next/link";
import { useMemo } from "react";

type Props = {
  /** The slides as an anonymous visitor sees them; the page itself is the same for everyone. */
  slides: readonly CoverSlide[];
  /** The sale whose registration decides the signed-in swaps. */
  leadSale: (BidViewerSale & { id: string }) | null;
  signedIn: boolean;
};

/**
 * The home cover. The server draws it for everyone; for a signed-in person the status line and
 * the link on the lead sale change once their registration is known (approved, pending or
 * declined). Nothing else on the cover depends on who is looking.
 */
export function HomeCover({ slides, leadSale, signedIn }: Props) {
  const viewer = useCoverViewer(leadSale?.id ?? null, signedIn);
  const shown = useMemo(
    () =>
      leadSale && viewer !== "anonymous"
        ? slides.map((slide) =>
            slide.id === leadSale.id
              ? withBidViewer(slide, leadSale, viewer, HOME_COVER_LINKS)
              : slide,
          )
        : slides,
    [slides, leadSale, viewer],
  );
  return (
    <MarketingCover
      slides={shown}
      label={HOME_COVER_LABEL}
      Link={Link}
      priority
      srcSetFor={bidCoverSrcSet}
      onSrcSetFallback={reportImageFallback}
      headerSignal={<BidHeroSignal />}
    />
  );
}
