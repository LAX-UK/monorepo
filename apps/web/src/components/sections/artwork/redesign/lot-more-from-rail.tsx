"use client";

import { LotCard } from "@/components/lot-card/lot-card";
import { LotCardQuickLook } from "@/components/lot-card/lot-card-quick-look";
import { timerText } from "@/components/lot-timer/format";
import {
  lotQuickLookFromRailCard,
  lotQuickLookRailDeck,
} from "@/components/marketing/lot-quick-look/mappers";
import { OutboundMark } from "@/components/marketing/outbound-mark";
import { OwnerBadge } from "@/components/marketing/owner-badge";
import { MarketingWatchlistHeart } from "@/components/marketing/watchlist-heart-button";
import type {
  LotRailCardVM,
  LotRelatedRailVM,
} from "@/components/sections/artwork/artwork-view-models";
import { ArtworkWatchToggle } from "@/components/sections/artwork/artwork-watch-toggle";
import { AdaptiveFrameImage } from "@/components/ui/adaptive-frame-image";
import {
  AdaptiveMediaFrame,
  AdaptiveMediaFrameContainer,
} from "@/components/ui/adaptive-media-frame";
import { useViewerMayTakePart } from "@/lib/auth/use-viewer-may-take-part";
import { lotCardBidAction } from "@/lib/lot-card/lot-card-bid-action";
import { useLotRailLive } from "@/lib/marketing/artwork/lot-rail-live.client";
import { FOCUS_RING } from "@/lib/marketing/chrome";
import type { LiveCardFields } from "@/lib/marketing/saleroom/card-live-state";
import { LOT_CARD_GRID_SLOTS } from "@/lib/media/overlay-slot-presets";
import { useClockNow } from "@/lib/time/use-clock";
import { Button } from "@auction/ui/lax/button";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { TextLink } from "@auction/ui/lax/text-link";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

type Props = {
  rail: LotRelatedRailVM;
  currentUserId?: string | null;
  isAuthenticated: boolean;
  /** Lot ids in the user's watchlist (for `initialWatching`). */
  watchedLotIds: readonly string[];
  /** `rich` (default) keeps the historical card with estimate / current bid /
   * Bid + Watch CTAs. `compact` renders a slimmed mockup tile (image + title,
   * artist · price). Both layouts are LSP-substitutable.
   */
  density?: "rich" | "compact";
};

/** The time to a lot's close: a date beyond a week ("Thu 12 Nov"), else the time left. */
function closingText(msLeft: number, now: number): string {
  const { words, date } = timerText(msLeft, now);
  return date ?? words;
}

/**
 * The lot grids' open-lot rule (`lotCardBidAction` with no sale, as `lotCardGridAction` asks it):
 * "Bid" only on an open lot that takes web bids. The rail's cards carry no lot state, so none is
 * offered until the live read says the lot is open.
 */
function railCardOffersBid(card: LotRailCardVM, cardLive: LiveCardFields | null): boolean {
  if (!cardLive) return false;
  const action = lotCardBidAction({
    lotStatus: cardLive.status,
    lotHref: card.href,
    sale: null,
    inRoomOnly: card.inRoomOnly === true,
    viewer: null,
  });
  return action?.kind === "bid";
}

/** The sale a card's lot is in, short and cut to one line; only a seller rail's cards carry one. */
function RailSaleName({ saleTitle }: { saleTitle: string | undefined }) {
  if (!saleTitle) return null;
  return (
    <p className="m-0 truncate text-xs text-on-surface-variant" title={saleTitle}>
      {saleTitle}
    </p>
  );
}

/** Figma: “More from …” with up to four 320px cards and Bid / Follow CTAs.
 */
export function LotMoreFromRail({
  rail,
  currentUserId = null,
  isAuthenticated,
  watchedLotIds,
  density = "rich",
}: Props) {
  // `null` during SSR + first client render so the per-card "Closing: …" text
  // matches between server and client; updates every 30s after mount.
  const nowMs = useClockNow(30_000);
  // CO-7: the rail's cards carry no bid state; price, label and close fill from a live read.
  const live = useLotRailLive(rail);
  // Staff never get Bid; none while the session is read.
  const mayTakePart = useViewerMayTakePart();
  if (rail.cards.length === 0 || !rail.heading) {
    return null;
  }
  const isCompact = density === "compact";
  const quickLookDeck = lotQuickLookRailDeck(rail.cards, live);

  return (
    <section className="mt-20 w-full border-t border-border-hairline pt-16">
      <div className="mb-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          {rail.mode === "sale" && rail.heading.startsWith("More from ") ? (
            <>
              <p className="text-base leading-4 text-on-surface-variant">More from</p>
              <h2 className="mt-1 text-2xl font-semibold leading-6 text-on-surface">
                {rail.heading.slice("More from ".length)}
              </h2>
            </>
          ) : (
            <h2 className="text-2xl font-semibold leading-6 text-on-surface">{rail.heading}</h2>
          )}
        </div>
        {rail.viewAuctionHref ? (
          <TextLink Link={Link} href={rail.viewAuctionHref} chevron>
            View auction
          </TextLink>
        ) : null}
      </div>
      <ul className="flex list-none gap-5 overflow-x-auto pb-3">
        {rail.cards.map((c, cardIndex) => {
          const cardLive = live?.get(c.id) ?? null;
          const endTime = cardLive?.endTime ?? null;
          const closing =
            nowMs == null || endTime == null
              ? null
              : closingText(new Date(endTime).getTime() - nowMs, nowMs);
          return (
            <li key={c.id} className="w-[200px] shrink-0 min-w-0">
              {isCompact ? (
                <AdaptiveMediaFrame
                  src={c.imageUrl}
                  objectFit="contain"
                  slots={LOT_CARD_GRID_SLOTS}
                  className="flex h-full min-w-0 flex-col"
                >
                  <LotCard
                    href={c.href}
                    title={c.title}
                    lotLabel={c.lotNumber != null ? `Lot ${c.lotNumber}` : null}
                    mediaStyle="wall"
                    MediaBox={AdaptiveMediaFrameContainer}
                    media={
                      <AdaptiveFrameImage
                        src={c.imageUrl}
                        // alt: inside a card whose title link names the lot
                        alt=""
                        objectFit="contain"
                        label="Lot artwork"
                        sizes="200px"
                      />
                    }
                    badge={
                      <OwnerBadge owned={Boolean(currentUserId && c.sellerId === currentUserId)} />
                    }
                    save={
                      // A lot run on ATG is watched on ATG, not here.
                      c.atgLine ? null : (
                        <MarketingWatchlistHeart
                          lotId={c.id}
                          lotTitle={c.title}
                          initialWatching={watchedLotIds.includes(c.id)}
                          isAuthenticated={isAuthenticated}
                          loginNextPath={c.href}
                          layout="inline"
                          surface="inline"
                        />
                      )
                    }
                    quickLook={
                      <LotCardQuickLook
                        vm={lotQuickLookFromRailCard(c, cardLive)}
                        options={{
                          deck: quickLookDeck,
                          deckIndex: cardIndex,
                          deckSourceLabel: rail.heading,
                          isAuthenticated,
                          watchedLotIds,
                          loginNextPath: c.href,
                        }}
                      />
                    }
                    meta={<RailSaleName saleTitle={c.saleTitle} />}
                    subtitle={
                      <p className="m-0 text-xs text-on-surface-variant">
                        {c.artistName ? `${c.artistName} \u00B7 ` : null}
                        {c.atgLine ? (
                          <span className="text-on-surface">
                            {c.atgLine.value}
                            {c.atgLine.outbound ? <OutboundMark className="ml-0.5 inline" /> : null}
                          </span>
                        ) : cardLive ? (
                          <span className="text-on-surface">
                            {cardLive.resultPending ? "Ended" : cardLive.currentBidValue}
                          </span>
                        ) : (
                          <span data-testid="rail-price-pending" aria-busy="true">
                            <Skeleton className="inline-block h-3 w-12 align-middle" />
                          </span>
                        )}
                      </p>
                    }
                  />
                </AdaptiveMediaFrame>
              ) : (
                <div className="flex h-full flex-col gap-4">
                  <AdaptiveMediaFrame
                    src={c.imageUrl}
                    objectFit="cover"
                    slots={LOT_CARD_GRID_SLOTS}
                  >
                    <Link
                      href={c.href}
                      className={cn(
                        "lax-card group relative block aspect-[4/5] w-full overflow-hidden rounded-sm bg-brand-900",
                        FOCUS_RING,
                      )}
                    >
                      <AdaptiveMediaFrameContainer className="absolute inset-0">
                        <AdaptiveFrameImage
                          src={c.imageUrl}
                          alt={c.imageAlt}
                          objectFit="cover"
                          label="Lot artwork"
                          className="size-full"
                          imgClassName="size-full object-cover lax-card-zoom"
                          sizes="200px"
                        />
                        <OwnerBadge
                          owned={Boolean(currentUserId && c.sellerId === currentUserId)}
                          className="absolute right-2 top-2"
                        />
                      </AdaptiveMediaFrameContainer>
                    </Link>
                  </AdaptiveMediaFrame>
                  <div className="flex flex-1 flex-col gap-2">
                    <p className="text-sm font-bold leading-4 text-warning-on-surface">
                      {c.lotNumber != null ? `Lot ${c.lotNumber}` : "Lot"}
                    </p>
                    <RailSaleName saleTitle={c.saleTitle} />
                    <div>
                      <p className="text-sm font-semibold leading-5 text-on-surface underline-offset-2 group-hover:underline">
                        {c.title}
                      </p>
                      {c.artistName ? (
                        <p className="mt-1 text-sm font-normal text-on-surface-variant">
                          {c.artistName}
                        </p>
                      ) : null}
                    </div>
                    {c.estimateLine ? (
                      <div>
                        <p className="text-xs text-on-surface-variant">Estimate</p>
                        <p className="text-sm font-medium text-on-surface-variant">
                          {c.estimateLine}
                        </p>
                      </div>
                    ) : null}
                    {c.atgLine ? (
                      <div>
                        <p className="text-xs text-on-surface-variant">{c.atgLine.label}</p>
                        <p className="text-sm font-semibold text-on-surface">
                          {c.atgLine.value}
                          {c.atgLine.outbound ? <OutboundMark className="ml-1 inline" /> : null}
                        </p>
                      </div>
                    ) : cardLive ? (
                      <div>
                        <p className="text-xs text-on-surface-variant">
                          {cardLive.resultPending ? "Result" : cardLive.currentBidLabel}
                        </p>
                        <p className="text-sm font-semibold text-on-surface">
                          {cardLive.resultPending ? "Ended" : cardLive.currentBidValue}
                        </p>
                      </div>
                    ) : (
                      // The price block's place, at its final size, until the live read lands.
                      <div data-testid="rail-price-pending" aria-busy="true">
                        <Skeleton className="h-4 w-16" />
                        <Skeleton className="mt-1 h-5 w-20" />
                      </div>
                    )}
                    {c.atgLine ? null : (
                      <p className="whitespace-nowrap text-sm text-on-surface-variant">
                        <span className="text-xs">Closing: </span>
                        <span className="font-semibold text-on-surface" suppressHydrationWarning>
                          {closing ?? "\u00A0"}
                        </span>
                      </p>
                    )}
                    <div className="mt-auto flex w-full flex-col gap-2 pt-1">
                      {mayTakePart === true &&
                      c.deliveryMode !== "onsite" &&
                      !c.atgLine &&
                      railCardOffersBid(c, cardLive) ? (
                        <Button
                          variant="secondary"
                          asChild
                          className="w-full border-outline-variant text-on-surface"
                        >
                          <Link href={`${c.href}#lot-bid-entry`}>Bid</Link>
                        </Button>
                      ) : null}
                      {c.atgLine ? null : (
                        <div className="min-w-0 w-full">
                          <ArtworkWatchToggle
                            lotId={c.id}
                            initialWatching={watchedLotIds.includes(c.id)}
                            isAuthenticated={isAuthenticated}
                            loginNextPath={c.href}
                            appearance="outlined-block"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
