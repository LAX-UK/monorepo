import { SaleLifecycleBadge } from "@/components/marketing/sale-lifecycle-badge";
import { BidResponsiveImg } from "@/components/media/bid-responsive-img";
import type { CardRowCount } from "@/lib/home-sections/card-row";
import type { HomeLiveCard } from "@/lib/home-sections/live-now";
import type { HomeCardImage } from "@/lib/home-sections/types";
import { MARKETING_CARD_LIFT } from "@/lib/marketing/chrome";
import { bidCardSrcSet } from "@/lib/media/bid-image-src-set";
import {
  CARD_LINK_CARD,
  CardLink,
  CardLinkCue,
  CardLinkRaised,
} from "@auction/marketing-ui/card-link";
import {
  LOT_PREVIEW_STRIP_SIZES,
  LotPreviewStrip,
} from "@auction/marketing-ui/lot-media/lot-preview-strip";
import { MarketingCardMedia } from "@auction/marketing-ui/marketing-card-media";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import { HomeLiveCardAction } from "./home-live-card-action";
import { HomeLiveCloseLine } from "./home-live-close-line";

type Props = {
  /** The live state: a sale that is open for bidding now. */
  live: HomeLiveCard;
  /** How many cards share the row, which sizes the cover's file. */
  columns: CardRowCount;
  signedIn: boolean;
  /** False for staff, who get no bidding actions. */
  canParticipate: boolean;
};

/**
 * A live card's cover is shown from 768px only. Two cards are halves of the row; three are thirds
 * from 1024px and halves between.
 */
const LIVE_PICTURE_SIZES: Record<CardRowCount, string> = {
  2: "(min-width: 768px) 50vw, 100vw",
  3: "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw",
};

function Picture({
  image,
  className,
  sizes,
}: { image: HomeCardImage; className: string; sizes: string }) {
  return (
    <BidResponsiveImg
      src={image.src}
      srcSet={bidCardSrcSet(image.src)}
      sizes={sizes}
      alt=""
      // A cover that cannot load leaves the card on its plain surface, as a sale with no cover does.
      whenFailed="hide"
      loading="lazy"
      decoding="async"
      className={cn("absolute inset-0 size-full object-cover", className)}
      style={{ objectPosition: `${image.focal.x * 100}% ${image.focal.y * 100}%` }}
    />
  );
}

/**
 * The live state of the sale card: the cover with the Live badge, the close line, the title, how
 * the sale is held and its lot count, the open lots as linked tiles, "View lots", and a second
 * action by viewer and sale (`liveCardAction`). No bid totals, no Quick look or heart: those belong to lot cards.
 * On a phone it is compact, with no cover picture: the strip carries the pictures. A sale with no
 * cover stands on the plain surface at every width.
 */
export function HomeLiveSaleCard({ live, columns, signedIn, canParticipate }: Props) {
  const { image, strip, close } = live;
  return (
    <article
      data-sale-card="live"
      className={cn(
        "group/card flex h-full flex-col overflow-hidden rounded-lax-card border border-border-hairline bg-surface",
        CARD_LINK_CARD,
        MARKETING_CARD_LIFT,
      )}
    >
      {image ? (
        // The cover shows from 768px, and only while its picture is there: one that fails leaves
        // the plain surface, and the Live badge stays in the body.
        <MarketingCardMedia className="relative hidden aspect-[3/2] shrink-0 bg-surface-container md:has-[img]:block">
          <Picture image={image} className="" sizes={LIVE_PICTURE_SIZES[columns]} />
          <SaleLifecycleBadge status="active" onImage className="absolute left-3 top-3 z-10" />
        </MarketingCardMedia>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-5">
        <SaleLifecycleBadge
          status="active"
          className={cn(
            "self-start",
            image ? "md:group-has-[>.lax-card-media_img]/card:hidden" : null,
          )}
        />
        {close ? (
          <p className="m-0 font-body text-lax-13 leading-5 text-on-surface-variant">
            <HomeLiveCloseLine close={close} />
          </p>
        ) : null}
        <div className="min-w-0">
          <h3 className="m-0 line-clamp-2 font-headline text-lg font-medium leading-7 text-on-surface">
            <CardLink href={live.href}>{live.title}</CardLink>
          </h3>
          <p className="m-0 mt-1 font-body text-sm leading-5 text-on-surface-variant">
            {live.meta}
          </p>
        </div>
        {strip ? (
          <LotPreviewStrip
            variant="row"
            moreCount={strip.moreCount}
            Link={Link}
            items={strip.lots.map((lot) => ({
              id: lot.id,
              ...(lot.href && lot.label ? { link: { href: lot.href, label: lot.label } } : {}),
              picture: (
                <BidResponsiveImg
                  src={lot.src}
                  srcSet={bidCardSrcSet(lot.src)}
                  sizes={LOT_PREVIEW_STRIP_SIZES}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-contain"
                />
              ),
            }))}
          />
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-4 pt-1">
          <CardLinkCue className={buttonVariants({ variant: "primary", size: "lg" })}>
            View lots
          </CardLinkCue>
          <CardLinkRaised>
            <HomeLiveCardAction
              saleId={live.id}
              title={live.title}
              bidding={live.bidding}
              signedIn={signedIn}
              canParticipate={canParticipate}
            />
          </CardLinkRaised>
        </div>
      </div>
    </article>
  );
}
