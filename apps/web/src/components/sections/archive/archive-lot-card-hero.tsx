"use client";

import { OwnerBadge } from "@/components/marketing/owner-badge";
import { AdaptiveFrameImage } from "@/components/ui/adaptive-frame-image";
import {
  AdaptiveMediaFrame,
  AdaptiveMediaFrameContainer,
} from "@/components/ui/adaptive-media-frame";
import { HeroVerticalScrim } from "@/components/ui/hero-tone-scrim";
import { OverlayToneText } from "@/components/ui/overlay-tone-text";
import { archiveLotResult } from "@/lib/archive/archive-lot-result";
import { FOCUS_RING } from "@/lib/marketing/chrome";
import { lotImagePreview } from "@/lib/media/lot-image-preview";
import { EDITORIAL_BOLD_SLOTS } from "@/lib/media/overlay-slot-presets";
import { toPublicStatusBadgeProps } from "@/lib/presenters/public-status-badge";
import { resolveLotStatusPresentation } from "@/lib/presenters/status-presentation";
import { LONDON_TIME_ZONE, formatMonthYear } from "@auction/datetime";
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
  return (
    <article className="lax-card lax-card-lift overflow-hidden rounded-xl border border-border-hairline bg-surface-container-lowest ring-1 ring-outline-variant/10">
      <Link href={href} className={cn("group block rounded-xl", FOCUS_RING)}>
        <AdaptiveMediaFrameContainer className="relative aspect-[16/10] overflow-hidden bg-surface-container-low">
          <AdaptiveFrameImage
            src={img}
            // alt: the link this picture sits in is named by the lot title printed over it
            alt=""
            objectFit="cover"
            preview={lotImagePreview(a)}
            label="Lot artwork"
            className="absolute inset-0 size-full"
            imgClassName="size-full object-cover lax-card-zoom"
            sizes="(max-width: 768px) 100vw, 42rem"
          />
          <HeroVerticalScrim />
          <div
            className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-6"
            data-overlay-content-block
          >
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <StatusBadge {...toPublicStatusBadgeProps(statusPresentation)} onImage>
                  {statusPresentation.label}
                </StatusBadge>
                <span className="font-label text-xs font-medium text-on-surface-variant">
                  {closingSeason(a.endTime)}
                </span>
              </div>
              <OverlayToneText
                as="h3"
                variant="display"
                className="font-headline text-2xl font-medium leading-tight tracking-tight drop-shadow-sm sm:text-3xl"
              >
                {a.title}
              </OverlayToneText>
            </div>
            <OwnerBadge owned={isOwner} className="shrink-0 backdrop-blur-sm" />
          </div>
        </AdaptiveMediaFrameContainer>

        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-border-hairline p-5 sm:p-6">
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
      </Link>
    </article>
  );
}

/** Editorial single-column card — distinct from staggered grid `PastAuctionCard`. */
export function ArchiveLotCardHero({ row, href, isOwner = false }: Props) {
  const a = row.auction;
  const img = a.images[0];

  const inner = <ArchiveHeroCardInner row={row} isOwner={isOwner} img={img} href={href} />;

  if (!img) return inner;

  return (
    <AdaptiveMediaFrame src={img} objectFit="cover" slots={EDITORIAL_BOLD_SLOTS}>
      {inner}
    </AdaptiveMediaFrame>
  );
}
