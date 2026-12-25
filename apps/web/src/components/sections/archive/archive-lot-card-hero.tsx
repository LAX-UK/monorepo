"use client";

import { OwnerBadge } from "@/components/marketing/owner-badge";
import { MediaImage } from "@/components/ui/media-image";
import { archiveLotResult } from "@/lib/archive/archive-lot-result";
import { FOCUS_RING } from "@/lib/marketing/chrome";
import { lotImagePreview } from "@/lib/media/lot-image-preview";
import { toPublicStatusBadgeProps } from "@/lib/presenters/public-status-badge";
import { resolveLotStatusPresentation } from "@/lib/presenters/status-presentation";
import { LONDON_TIME_ZONE, formatMonthYear } from "@auction/datetime";
import { lotCardMediaClasses } from "@auction/marketing-ui/lot-media/lot-card-media-frame";
import type { Lot } from "@auction/types";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

function closingSeason(endTime: Date): string {
  return formatMonthYear(endTime, LONDON_TIME_ZONE, { short: true });
}

export type ArchiveLotHeroRow = {
  auction: Lot;
  sellerName: string;
};

type Props = {
  row: ArchiveLotHeroRow;
  href: string;
  isOwner?: boolean;
};

function ArchiveHeroCardInner({
  row,
  isOwner,
  img,
  href,
}: {
  row: ArchiveLotHeroRow;
  isOwner: boolean;
  img: string | undefined;
  href: string;
}) {
  const a = row.auction;
  const result = archiveLotResult(a);
  const statusPresentation = resolveLotStatusPresentation(a.status, result.statusContext);
  const frame = lotCardMediaClasses("wall");
  return (
    <article className="lax-card lax-card-lift overflow-hidden rounded-xl border border-border-hairline bg-surface-container-lowest ring-1 ring-outline-variant/10">
      <Link href={href} className={cn("group block rounded-xl", FOCUS_RING)}>
        {/* The shared lot frame: 4:5, the work whole on the mat. Capped so the card fits a laptop screen. */}
        <div
          data-testid="archive-lot-card-media"
          className={cn(
            "lax-card-media relative mx-auto w-full max-w-md overflow-hidden",
            frame.frame,
          )}
        >
          <div className="absolute inset-0 block">
            <span aria-hidden className={cn("block size-full", frame.inset)}>
              <span className={cn("relative block size-full", frame.image)}>
                <MediaImage
                  src={img}
                  // alt: the link this picture sits in is named by the lot title below it
                  alt=""
                  label="Lot artwork"
                  className="lax-card-zoom"
                  sizes="(max-width: 768px) 100vw, 28rem"
                  {...lotImagePreview(a)}
                />
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border-hairline p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <StatusBadge {...toPublicStatusBadgeProps(statusPresentation)}>
                  {statusPresentation.label}
                </StatusBadge>
                <span className="font-label text-xs font-medium text-on-surface-variant">
                  {closingSeason(a.endTime)}
                </span>
              </div>
              <h3 className="m-0 font-headline text-2xl font-medium leading-tight tracking-tight text-on-surface sm:text-3xl">
                {a.title}
              </h3>
            </div>
            <OwnerBadge owned={isOwner} className="shrink-0" />
          </div>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              {a.medium ? (
                <p className="line-clamp-2 font-body text-sm text-on-surface-variant">{a.medium}</p>
              ) : null}
              <p className="font-body text-sm text-on-surface-variant">{row.sellerName}</p>
            </div>
            {result.hammer ? (
              <div className="text-right">
                <p className="mb-1 font-label text-xs font-medium text-on-surface-variant">
                  {result.hammer.label}
                </p>
                <p className="font-headline text-2xl tabular-nums text-on-surface">
                  {result.hammer.value}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </Link>
    </article>
  );
}

/** Editorial single-column card — distinct from staggered grid `PastAuctionCard`. */
export function ArchiveLotCardHero({ row, href, isOwner = false }: Props) {
  const img = row.auction.images[0];
  return <ArchiveHeroCardInner row={row} isOwner={isOwner} img={img} href={href} />;
}
