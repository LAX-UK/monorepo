"use client";

import { MarketingWatchlistHeart } from "@/components/marketing/watchlist-heart-button";
import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import { atgHeartWithheld } from "@/lib/catalog/is-atg-run-lot";
import { LotQuickLookTrigger } from "./lot-quick-look-trigger";
import { type SaleroomQuickLookBid, saleroomLotQuickLook } from "./saleroom-lot-quick-look";

type Props = {
  lot: SaleLotCardVM;
  isAuthenticated: boolean;
  /** What the sale page knows about bidding; the list row's quick look says what the tile's does. */
  bid?: SaleroomQuickLookBid;
};

/** Watchlist + quick-look beside list row title (not on the 96px thumb). */
export function SaleroomLotListActions({ lot, isAuthenticated, bid }: Props) {
  const quickLook = saleroomLotQuickLook(lot, isAuthenticated, bid);
  return (
    <div className="flex shrink-0 items-center gap-2">
      {atgHeartWithheld(
        { external: lot.cardLine.external, closed: lot.watchClosed },
        bid?.canParticipate,
      ) ? null : (
        <MarketingWatchlistHeart
          lotId={lot.id}
          lotTitle={lot.title}
          initialWatching={lot.viewerIsWatching}
          isAuthenticated={isAuthenticated}
          loginNextPath={lot.href}
          layout="inline"
          surface="inline"
        />
      )}
      <LotQuickLookTrigger
        vm={quickLook.vm}
        layout="inline"
        surface="inline"
        options={quickLook.options}
      />
    </div>
  );
}
