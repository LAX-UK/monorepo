import { LotCard } from "@/components/lot-card/lot-card";
import { lotCardGridAction } from "@/components/lot-card/lot-card-action";
import { LotCardBidderState } from "@/components/lot-card/lot-card-bidder-state";
import { LotCardFigures } from "@/components/lot-card/lot-card-figures";
import { LotCardQuickLook } from "@/components/lot-card/lot-card-quick-look";
import { lotQuickLookFromHomeLot } from "@/components/marketing/lot-quick-look/home-lot-quick-look";
import { MarketingWatchlistHeart } from "@/components/marketing/watchlist-heart-button";
import { MediaImage } from "@/components/ui/media-image";
import type { HomeLotCard } from "@/lib/home-sections/types";

export type HomeLotWatch = {
  isAuthenticated: boolean;
  watchedLotIds: readonly string[];
  /** The viewer may take part (bid), from the page's viewer read: staff get no Bid. */
  canParticipate: boolean;
};

const HOME_LOT_SIZES = "(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw";

/**
 * The details read top-down under the title and only the action sits at the foot, so a card with
 * a short line leaves no gap under its title. The shared card pins its whole foot to the bottom.
 */
const DETAILS_FROM_TOP =
  "[&_.lot-card-foot]:self-stretch [&_[data-testid=lot-card-action]]:mt-auto";

/** What a room sale's card says where an online lot shows its clock. */
function inRoomLine(lot: HomeLotCard): string | null {
  if (!lot.inRoomOnly) return null;
  return lot.status === "active" ? "In the room now" : "In the room";
}

/** A home rail lot as the one lot card: heart on the "Lot N" line, quick look on hover. */
export function HomeLot({
  lot,
  watch,
  sizes = HOME_LOT_SIZES,
  showSale = false,
}: {
  lot: HomeLotCard;
  watch: HomeLotWatch;
  /** The picture's `sizes`, for a grid that is not the rails' three columns on a tablet. */
  sizes?: string;
  /** Names the lot's sale under its figures: for a section whose lots come from several sales. */
  showSale?: boolean;
}) {
  const room = inRoomLine(lot);
  return (
    <LotCard
      className={DETAILS_FROM_TOP}
      href={lot.href}
      title={lot.title}
      lotLabel={lot.lotLabel}
      mediaStyle={lot.displayStyle}
      media={<MediaImage src={lot.imageUrl} alt={lot.title} label="Lot artwork" sizes={sizes} />}
      save={
        lot.watchable && !lot.line.external ? (
          <MarketingWatchlistHeart
            lotId={lot.id}
            lotTitle={lot.title}
            initialWatching={watch.watchedLotIds.includes(lot.id)}
            isAuthenticated={watch.isAuthenticated}
            loginNextPath="/"
            layout="inline"
            surface="inline"
          />
        ) : null
      }
      quickLook={
        <LotCardQuickLook
          vm={lotQuickLookFromHomeLot(lot)}
          options={{
            isAuthenticated: watch.isAuthenticated,
            watchedLotIds: watch.watchedLotIds,
            loginNextPath: "/",
            bidOffered: watch.canParticipate,
          }}
        />
      }
      subtitle={lot.artistName}
      meta={
        <>
          <LotCardFigures estimate={lot.estimate} model={lot.line} />
          {room ? (
            <p className="m-0 font-label text-xs font-medium leading-4 text-on-surface-variant">
              {room}
            </p>
          ) : null}
          {showSale && lot.saleTitle ? (
            <p className="m-0 mt-1 line-clamp-1 border-t border-outline-variant/40 pt-1.5 font-body text-xs leading-4 text-on-surface-variant">
              {lot.saleTitle}
            </p>
          ) : null}
          <LotCardBidderState lotId={lot.id} lotHref={lot.href} lotTitle={lot.title} />
        </>
      }
      action={lotCardGridAction(lot, watch.canParticipate)}
    />
  );
}
