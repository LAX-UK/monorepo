import type { LotActionContext } from "@/components/lot-page/lot-action-area";
import { LotAnnouncerProvider } from "@/components/lot-page/lot-announcer";
import { LotBidHistory } from "@/components/lot-page/lot-bid-history";
import { LotDetails } from "@/components/lot-page/lot-details";
import { LotIdentity } from "@/components/lot-page/lot-identity";
import { LotMedia } from "@/components/lot-page/lot-media/lot-media";
import { LotPageViewProvider } from "@/components/lot-page/lot-page-view-context";
import { LotPriceBlock } from "@/components/lot-page/lot-price-block";
import { LotSalePaddle } from "@/components/lot-page/lot-sale-paddle";
import { LotSecondaryActions } from "@/components/lot-page/lot-secondary-actions";
import { LotTimeEffects } from "@/components/lot-page/lot-time-effects.lazy";
import type { LotTemplateData } from "@/lib/lot-page/lot-template-props";
import { lotImageTransitionName } from "@/lib/view-transitions";
import type { LotBadgeCopy } from "@auction/domain";
import { LaxDensityProvider } from "@auction/ui/lax/density";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { TooltipProvider } from "@auction/ui/lax/tooltip";
import { type ReactNode, ViewTransition } from "react";

/**
 * A lot sold on another platform: its own state badge and its panel, in place of the price block.
 * The marker is the "Bidding on ATG" chip, set only when the badge does not already name the platform.
 */
export type ExternalLotSlot = { badge: LotBadgeCopy; panel: ReactNode; marker?: string };

export type LotTemplateProps = LotTemplateData & {
  /** The bid area of the price block: the bid button and the dialog it opens. */
  bidEntry: LotActionContext["bidEntry"];
  /** The action area of a lot in an in-room-only sale; left out where the page has none. */
  inRoomEntry?: LotActionContext["inRoomEntry"];
  /** Under the bid area of a lot in a hybrid sale: the telephone line; left out for any other. */
  otherWays?: LotActionContext["otherWays"];
  /** Set for a lot run on ATG: LAX shows no price, bid or clock for it. */
  external?: ExternalLotSlot;
  /** A notice above the work: a catalogue preview, or a sale on the floor now. */
  banner?: ReactNode;
  /** Under the history: the live stream and the condition report request. */
  supplementary?: ReactNode;
  /** After the details: more from the same seller. */
  footer?: ReactNode;
};

/**
 * The lot template: the work on the left and, beside it, who made it, the price and the one
 * thing to do next, then watch and share and the bid history; the details come below. One
 * layout for every moment of a lot's life, driven by the lot's view (see `buildLotPageView`).
 */
export function LotTemplate({
  source,
  lot,
  artist,
  factsLine,
  viewerCaption,
  details,
  premiumTerms,
  storageTerms,
  bidEntry,
  inRoomEntry,
  otherWays,
  external,
  sale,
  initialWatching,
  media,
  banner,
  supplementary,
  footer,
}: LotTemplateProps) {
  const actions: LotActionContext = {
    bidEntry,
    inRoomEntry: inRoomEntry ?? null,
    otherWays: otherWays ?? null,
    salePaddle: <LotSalePaddle />,
    lotId: lot.id,
    artist: artist ? { id: artist.id, name: artist.name } : null,
    signedIn: source.signedIn,
    lotPath: lot.path,
    saleHref: sale.href,
    saleLabel: sale.label,
  };
  return (
    <LaxDensityProvider density="client">
      <TooltipProvider>
        <div {...laxDensityAttributes("client")} className="font-lax text-lax-fg">
          <LotPageViewProvider source={source}>
            <LotAnnouncerProvider>
              <LotTimeEffects />
              {banner ? <div className="mb-4">{banner}</div> : null}
              <div className="grid gap-6 lg:pb-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-14">
                {/* A search result's picture grows into the lot's pictures (same name, `lax-morph`).
                    Drawn here on the server so the page's JavaScript carries none of it. */}
                <ViewTransition
                  name={lotImageTransitionName(lot.id)}
                  share="lax-morph"
                  default="none"
                >
                  <LotMedia
                    title={lot.title}
                    images={lot.images}
                    slides={lot.slides}
                    displayStyle={media.style}
                    pairsTwoFaces={media.pairsTwoFaces}
                    caption={viewerCaption}
                  />
                </ViewTransition>
                <div className="min-w-0 lg:sticky lg:top-[calc(var(--header-offset,var(--header-height,4rem))+1.5rem)]">
                  <LotIdentity
                    lotNumber={lot.lotNumber}
                    title={lot.title}
                    artist={artist}
                    factsLine={factsLine}
                    {...(external ? { badgeOverride: external.badge } : {})}
                    {...(external?.marker ? { platformMarker: external.marker } : {})}
                  />
                  {external ? (
                    <div className="mt-6">{external.panel}</div>
                  ) : (
                    <LotPriceBlock actions={actions} />
                  )}
                  <LotSecondaryActions
                    lotId={lot.id}
                    title={lot.title}
                    shareUrl={lot.shareUrl}
                    initialWatching={initialWatching}
                    signedIn={source.signedIn}
                    lotPath={lot.path}
                    watchable={!external}
                  />
                  {/* LAX holds no bids for a lot run on ATG. */}
                  {external ? null : <LotBidHistory />}
                  {/* The islands inside render nothing for a lot that is over, so the wrapper and its margin go with them. */}
                  {supplementary ? (
                    <div className="mt-6 grid gap-4 empty:hidden">{supplementary}</div>
                  ) : null}
                </div>
              </div>
              <LotDetails
                details={details}
                premiumTerms={premiumTerms}
                storageTerms={storageTerms}
              />
              {footer}
            </LotAnnouncerProvider>
          </LotPageViewProvider>
        </div>
      </TooltipProvider>
    </LaxDensityProvider>
  );
}
