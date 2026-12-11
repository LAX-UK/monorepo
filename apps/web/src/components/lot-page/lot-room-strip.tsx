import { MediaImage } from "@/components/ui/media-image";
import type { RoomStripView } from "@/lib/lot-page/room-strip";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { TextLink } from "@auction/ui/lax/text-link";
import { Video } from "lucide-react";
import Link from "next/link";

/**
 * The strip in the price box while the sale is live: which lot is on the block, how far away this
 * one is, and a way to watch. The words are a polite status region, so a screen reader hears them
 * when the lot on the block changes and says nothing while it stays the same. The picture is
 * decoration (the words name the lot) and is left out on a phone, where the strip is one column.
 */
export function LotRoomStrip({ strip }: { strip: RoomStripView }) {
  return (
    <section
      aria-label="The sale room"
      className="mt-4 flex flex-col gap-3 rounded-lax-menu bg-lax-sunken p-3 sm:flex-row sm:items-center"
      data-testid="lot-room-strip"
    >
      {strip.thumbnail ? (
        <MediaImage
          src={strip.thumbnail.src}
          // alt: decoration; the strip's words name the lot
          alt=""
          sizes="40px"
          className="hidden h-12 w-10 shrink-0 overflow-hidden rounded-sm sm:block"
          imgClassName="object-cover"
        />
      ) : null}
      {/* biome-ignore lint/a11y/useSemanticElements: <output> may hold only phrasing content; the strip holds blocks. */}
      <div role="status" aria-live="polite" className="min-w-0 flex-1">
        <div className="text-lax-14 leading-5 font-medium text-lax-fg">{strip.headline}</div>
        {strip.detail || strip.orderOfSaleHref ? (
          <div className="text-lax-13 leading-5 text-lax-muted">
            {strip.detail}
            {strip.detail && strip.orderOfSaleHref ? " · " : null}
            {strip.orderOfSaleHref ? (
              <TextLink href={strip.orderOfSaleHref} Link={Link} className="text-lax-13">
                Order of sale
              </TextLink>
            ) : null}
          </div>
        ) : null}
      </div>
      {strip.watchHref ? (
        <ButtonLink
          href={strip.watchHref}
          Link={Link}
          variant="secondary"
          size="sm"
          icon={<Video aria-hidden />}
          className="w-full shrink-0 sm:w-auto"
        >
          Watch the sale
        </ButtonLink>
      ) : null}
    </section>
  );
}
