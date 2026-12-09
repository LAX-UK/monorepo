import { SaleLifecycleBadge } from "@/components/marketing/sale-lifecycle-badge";
import { BidResponsiveImg } from "@/components/media/bid-responsive-img";
import type { AlsoLiveRow } from "@/lib/home-sections/also-live";
import { MARKETING_CARD_LIFT } from "@/lib/marketing/chrome";
import { bidCardSrcSet } from "@/lib/media/bid-image-src-set";
import {
  CARD_LINK_CARD,
  CardLink,
  CardLinkCue,
  CardLinkRaised,
} from "@auction/marketing-ui/card-link";
import { MarketingCardMedia } from "@auction/marketing-ui/marketing-card-media";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { cn } from "@auction/ui/lib/utils";
import { HomeLiveCardAction } from "./home-live-card-action";
import { HomeLiveCloseLine } from "./home-live-close-line";

type Props = {
  /** A sale that is open for bidding now and not on the cover. */
  row: AlsoLiveRow;
  signedIn: boolean;
  /** False for staff, who get no bidding actions. */
  canParticipate: boolean;
};

/** The picture is 76px wide on a phone and 120px from 768px. */
const PICTURE_SIZES = "(min-width: 768px) 120px, 76px";

/**
 * One live sale as a compact row: its cover, the Live badge, the title (the row's one link,
 * stretched over it), how the sale is held with its lot count, the close line, "View lots" and a
 * second action by viewer and sale (`liveCardAction`). No lots, bid totals, Quick look or heart:
 * those belong to the lot cards under it. A sale with no cover is the text alone.
 */
export function HomeAlsoLiveRow({ row, signedIn, canParticipate }: Props) {
  const { image, close } = row;
  return (
    <article
      data-also-live-row=""
      className={cn(
        "group/card grid h-full items-center gap-3 overflow-hidden rounded-lax-card border border-border-hairline bg-surface p-3 md:gap-4",
        image
          ? "grid-cols-[4.75rem_minmax(0,1fr)] md:grid-cols-[7.5rem_minmax(0,1fr)]"
          : "grid-cols-1",
        CARD_LINK_CARD,
        MARKETING_CARD_LIFT,
      )}
    >
      {image ? (
        // The picture is the sale's cover, kept to the point staff chose; one that fails to load
        // leaves the plain surface.
        <MarketingCardMedia className="relative aspect-[4/5] rounded-lax-badge bg-surface-container">
          <BidResponsiveImg
            src={image.src}
            srcSet={bidCardSrcSet(image.src)}
            sizes={PICTURE_SIZES}
            alt=""
            whenFailed="hide"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
            style={{ objectPosition: `${image.focal.x * 100}% ${image.focal.y * 100}%` }}
          />
        </MarketingCardMedia>
      ) : null}
      <div className="flex min-w-0 flex-col gap-1">
        <SaleLifecycleBadge status="active" className="mb-1 self-start" />
        <h3 className="m-0 line-clamp-2 font-headline text-base font-medium leading-6 text-on-surface md:text-lg md:leading-7">
          <CardLink href={row.href}>{row.title}</CardLink>
        </h3>
        <p className="m-0 font-body text-lax-13 leading-5 text-on-surface-variant">{row.meta}</p>
        {close ? (
          <p className="m-0 flex min-w-0 font-body text-lax-13 leading-5 text-on-surface-variant">
            <HomeLiveCloseLine close={close} />
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <CardLinkCue className={buttonVariants({ variant: "primary", size: "md" })}>
            View lots
          </CardLinkCue>
          <CardLinkRaised>
            <HomeLiveCardAction
              saleId={row.id}
              title={row.title}
              bidding={row.bidding}
              signedIn={signedIn}
              canParticipate={canParticipate}
            />
          </CardLinkRaised>
        </div>
      </div>
    </article>
  );
}
