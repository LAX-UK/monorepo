"use client";

import { MediaImage } from "@/components/ui/media-image";
import type { RoomStripView } from "@/lib/lot-page/room-strip";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Video } from "lucide-react";
import Link from "next/link";

/** Where the page's stream panel sits, so "Watch the sale" can take the viewer to it. */
export const SALE_STREAM_ANCHOR = "sale-stream";

/**
 * The strip in the price box while the sale is live: which lot is on the block, how far away this
 * one is, and a way to watch. It is a status region, so a screen reader hears it politely when
 * the lot on the block changes and says nothing while it stays the same. The picture is left out
 * on a phone, where the strip is one column.
 */
export function LotRoomStrip({ strip }: { strip: RoomStripView }) {
  return (
    <section
      aria-label="The sale room"
      className="mt-4 flex flex-col gap-3 rounded-lax-card border border-lax-line-subtle bg-lax-neutral-bg p-3 sm:flex-row sm:items-center"
      data-testid="lot-room-strip"
    >
      {strip.thumbnail ? (
        <MediaImage
          src={strip.thumbnail.src}
          alt={strip.thumbnail.alt}
          sizes="56px"
          className="hidden size-14 shrink-0 overflow-hidden rounded-md sm:block"
          imgClassName="object-cover"
        />
      ) : null}
      <output className="block min-w-0 flex-1">
        <p className="m-0 text-lax-14 leading-5 font-medium text-lax-fg">{strip.headline}</p>
        {strip.detail || strip.orderOfSaleHref ? (
          <p className="m-0 text-lax-13 leading-5 text-lax-muted">
            {strip.detail}
            {strip.detail && strip.orderOfSaleHref ? " · " : null}
            {strip.orderOfSaleHref ? (
              <Link href={strip.orderOfSaleHref} className="underline underline-offset-2">
                Order of sale
              </Link>
            ) : null}
          </p>
        ) : null}
      </output>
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
