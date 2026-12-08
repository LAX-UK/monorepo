import { BidResponsiveImg } from "@/components/media/bid-responsive-img";
import type { HomeComingUpRow } from "@/lib/home-sections/types";
import { bidCardSrcSet } from "@/lib/media/bid-image-src-set";
import { CARD_LINK_CARD, CardLink, CardLinkRaised } from "@auction/marketing-ui/card-link";
import { CoverTimeLine } from "@auction/marketing-ui/cover/cover-time-line";
import {
  LOT_PREVIEW_STRIP_SIZES,
  LotPreviewStrip,
} from "@auction/marketing-ui/lot-media/lot-preview-strip";
import { TextLink } from "@auction/ui/lax/text-link";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import { HomeSaleRemind } from "./home-sale-remind";

/**
 * One coming-up sale as a row of the calendar: the date, the sale, and Remind me. The whole row
 * opens the sale (the title is its one link, stretched over the row); Remind me and "Consign a
 * work" are their own controls. The lot strip is the desktop's: below 1024px the row is the date
 * and the sale alone. The row reaches 12px past the text on each side, so the focus ring around
 * it has room and the text stays on the section's edge.
 */
export function HomeComingUpRowItem({
  row,
  signedIn,
}: {
  row: HomeComingUpRow;
  signedIn: boolean;
}) {
  return (
    <article
      data-coming-up-row=""
      className={cn(
        CARD_LINK_CARD,
        "lax-card -mx-3 grid grid-cols-[8.75rem_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-lax-card px-3 py-4",
        "md:grid-cols-[9rem_minmax(0,1fr)_auto] md:items-center md:gap-x-6",
      )}
    >
      <p className="m-0 row-span-2 min-w-0 whitespace-nowrap font-body text-lax-13 leading-5 text-on-surface-variant md:row-span-1">
        <time dateTime={row.startsAt}>
          <span className="block font-headline text-lax-24 font-medium leading-none tabular-nums text-on-surface md:text-lax-28">
            {row.dateMain}
          </span>
          <span className="mt-1.5 block">{row.dateSub}</span>
        </time>
      </p>
      <div className="min-w-0">
        <h3 className="m-0 font-headline text-lg font-medium leading-7 text-on-surface">
          <CardLink href={row.href}>{row.title}</CardLink>
        </h3>
        <p className="m-0 mt-1 font-body text-sm leading-5 text-on-surface-variant">{row.meta}</p>
        {row.time ? (
          <p className="m-0 mt-1 font-body text-lax-13 leading-5 text-on-surface-variant">
            <CoverTimeLine text={row.time.text} tick={row.time.tick} />
          </p>
        ) : null}
        {row.consign ? (
          <CardLinkRaised className="mt-1 flex w-fit items-center">
            <TextLink href={row.consign.href} Link={Link} className="inline-flex items-center">
              {row.consign.label}
              <span className="sr-only"> for {row.title}</span>
            </TextLink>
          </CardLinkRaised>
        ) : null}
        {row.strip ? (
          <div className="mt-3 hidden w-72 lg:block">
            <LotPreviewStrip
              variant="row"
              moreCount={row.strip.moreCount}
              items={row.strip.lots.map((lot) => ({
                id: lot.id,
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
          </div>
        ) : null}
      </div>
      <div className="col-start-2 md:col-start-auto">
        <CardLinkRaised>
          <HomeSaleRemind saleId={row.id} saleHref={row.href} signedIn={signedIn} />
        </CardLinkRaised>
      </div>
    </article>
  );
}
