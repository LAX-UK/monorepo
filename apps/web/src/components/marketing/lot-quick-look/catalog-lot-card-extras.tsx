import type { LotCardExtras } from "@/components/lot-card/lot-card-extras";
import { LotCardQuickLook } from "@/components/lot-card/lot-card-quick-look";
import { MarketingWatchlistHeart } from "@/components/marketing/watchlist-heart-button";
import { atgLotWatchClosed } from "@/lib/catalog/atg-lot-result";
import { atgHeartWithheld, isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import type { CatalogLotVM } from "@auction/types";
import { lotQuickLookFromLot } from "./mappers";

type Viewer = {
  isAuthenticated: boolean;
  watchedLotIds: readonly string[];
  loginNextPath: string;
  /** The viewer may take part (bid): the quick look offers staff no Bid either. */
  canParticipate: boolean;
};

/** The save heart and quick look label of a search (catalogue grid) lot card. */
export function catalogLotCardExtras(lot: CatalogLotVM, viewer: Viewer): LotCardExtras {
  return {
    save: atgHeartWithheld(
      { external: isAtgRunLot(lot), closed: atgLotWatchClosed(lot) },
      viewer.canParticipate,
    ) ? null : (
      <MarketingWatchlistHeart
        lotId={lot.id}
        lotTitle={lot.title}
        initialWatching={viewer.watchedLotIds.includes(lot.id)}
        isAuthenticated={viewer.isAuthenticated}
        loginNextPath={viewer.loginNextPath}
        layout="inline"
        surface="inline"
      />
    ),
    // Search results: closing the quick look goes back to them.
    quickLook: (
      <LotCardQuickLook
        vm={lotQuickLookFromLot(lot)}
        options={{
          isAuthenticated: viewer.isAuthenticated,
          watchedLotIds: viewer.watchedLotIds,
          loginNextPath: viewer.loginNextPath,
          bidOffered: viewer.canParticipate,
          fromResults: true,
        }}
      />
    ),
  };
}
