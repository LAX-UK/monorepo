"use client";

import { LotCard } from "@/components/lot-card/lot-card";
import { LotCardBidderState } from "@/components/lot-card/lot-card-bidder-state";
import type { LotCardExtras } from "@/components/lot-card/lot-card-extras";
import { LotCardFigures } from "@/components/lot-card/lot-card-figures";
import { LotCardLine } from "@/components/lot-card/lot-card-line";
import { LotLifecycleStatusBadge } from "@/components/marketing/lot-lifecycle-status-badge";
import { SaleroomLotCatalogOverlay } from "@/components/sections/saleroom/saleroom-lot-catalog-overlay";
import type { SaleroomSaleForLifecycle } from "@/components/sections/saleroom/saleroom-lot-catalog-overlay";
import { AdaptiveFrameImage } from "@/components/ui/adaptive-frame-image";
import {
  AdaptiveMediaFrame,
  AdaptiveMediaFrameContainer,
} from "@/components/ui/adaptive-media-frame";
import { saleroomOnBlockBadge, saleroomOnBlockRingClass } from "@/lib/lot/lot-lifecycle";
import { LOT_CARD_GRID_SLOTS, LOT_CARD_TIMER_SLOTS } from "@/lib/media/overlay-slot-presets";
import { lotCardMediaFrame } from "@auction/marketing-ui/lot-media/lot-card-media-frame";
import { PLACEHOLDER_LABELS } from "@auction/ui/components/media-placeholder-labels";
import { Skeleton } from "@auction/ui/lax/skeleton";
import Link from "next/link";
import type { ReactNode } from "react";
import type { SaleLotCardVM } from "./view-models";

type Props = {
  lot: SaleLotCardVM;
  saleForLifecycle: SaleroomSaleForLifecycle;
  /** Tile only: the save heart (on the "Lot N" line) and the quick look label (on the picture). */
  extras?: LotCardExtras;
  /** List row actions beside title (inline heart + quick-look). */
  listActions?: ReactNode;
  actions?: ReactNode;
  sizes?: string;
  layout?: "tile" | "row";
};

const DEFAULT_SIZES = "(max-width: 768px) 50vw, (max-width: 1024px) 50vw, 25vw";
const ROW_IMAGE_SIZES = "96px";

/**
 * The price and clock line, or its place while the card waits for the live read (CO-7: the page
 * carries no bid state, so a pending card has no price, status or close to show).
 */
function CardPriceLine({ lot }: { lot: SaleLotCardVM }) {
  if (lot.pending) {
    return (
      <div
        data-testid="lot-card-line-pending"
        aria-busy="true"
        className="flex min-h-5 items-center"
      >
        <Skeleton className="h-4 w-32" />
      </div>
    );
  }
  return <LotCardLine model={lot.cardLine} />;
}

export function SaleroomLotCard({
  lot,
  saleForLifecycle,
  extras,
  listActions,
  actions,
  sizes = DEFAULT_SIZES,
  layout = "tile",
}: Props) {
  const isRow = layout === "row";

  if (isRow) {
    const rowImage = (
      <article className="lax-card group flex w-full min-w-0 flex-row gap-4 py-4">
        <div className="relative size-24 shrink-0">
          <Link
            href={lot.href}
            prefetch={false}
            className="relative block size-full overflow-hidden rounded-md bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:bg-surface-container-high"
            aria-label={`${lot.lotLabel ? `${lot.lotLabel}: ` : ""}${lot.title}`}
          >
            <AdaptiveMediaFrameContainer className="absolute inset-0">
              <AdaptiveFrameImage
                src={lot.imageUrl}
                alt={lot.imageAlt}
                label={PLACEHOLDER_LABELS.lot}
                objectFit="cover"
                sizes={ROW_IMAGE_SIZES}
                className="size-full"
                imgClassName="size-full object-cover lax-card-zoom"
                blurDataURL={lot.imageBlurDataURL}
                plate={lot.imagePlate}
              />
            </AdaptiveMediaFrameContainer>
          </Link>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {lot.lotLabel ? (
              <p className="font-label text-xs font-medium leading-4 text-on-surface-variant">
                {lot.lotLabel}
              </p>
            ) : null}
            {lot.isOnBlock ? <LotLifecycleStatusBadge badge={saleroomOnBlockBadge()} /> : null}
            {lot.pending || lot.cardLine.external ? null : (
              <SaleroomLotCatalogOverlay
                lot={lot}
                saleForLifecycle={saleForLifecycle}
                layout="inline"
                showTimer={false}
              />
            )}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <Link
                href={lot.href}
                prefetch={false}
                className="lax-card-title line-clamp-2 block text-base font-semibold leading-snug text-lax-fg underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:text-on-surface"
              >
                {lot.title}
              </Link>
              {lot.artistOrMedium ? (
                <p className="line-clamp-1 mt-0.5 text-xs font-normal leading-4 text-lax-fg dark:text-on-surface-variant">
                  {lot.artistOrMedium}
                </p>
              ) : null}
            </div>
            {listActions ? (
              <div className="pointer-events-auto relative z-[2] shrink-0">{listActions}</div>
            ) : null}
          </div>

          <div className="mt-auto flex flex-col gap-1">
            <LotCardFigures
              estimate={lot.estimateValue}
              model={lot.cardLine}
              line={<CardPriceLine lot={lot} />}
            />
            <LotCardBidderState lotId={lot.id} lotHref={lot.href} lotTitle={lot.title} />
          </div>

          {actions ? <div className="mt-1 w-full min-w-0">{actions}</div> : null}
        </div>
      </article>
    );

    // Always inside the frame, as the tile is: the row's image box needs it even with no picture.
    return (
      <AdaptiveMediaFrame src={lot.imageUrl} objectFit="cover" slots={LOT_CARD_GRID_SLOTS}>
        {rowImage}
      </AdaptiveMediaFrame>
    );
  }

  const fit = lotCardMediaFrame(lot.displayStyle).fit;
  const tile = (
    <LotCard
      href={lot.href}
      title={lot.title}
      lotLabel={lot.lotLabel}
      mediaStyle={lot.displayStyle}
      MediaBox={AdaptiveMediaFrameContainer}
      media={
        <AdaptiveFrameImage
          src={lot.imageUrl}
          alt={lot.imageAlt}
          label={PLACEHOLDER_LABELS.lot}
          objectFit={fit}
          sizes={sizes}
          blurDataURL={lot.imageBlurDataURL}
          plate={lot.imagePlate}
        />
      }
      status={
        lot.pending || lot.cardLine.external ? null : (
          <SaleroomLotCatalogOverlay
            lot={lot}
            saleForLifecycle={saleForLifecycle}
            layout="overlay"
            useOverlayChrome
            showTimer={false}
          />
        )
      }
      {...(lot.isOnBlock ? { pictureClassName: saleroomOnBlockRingClass } : {})}
      save={extras?.save}
      quickLook={extras?.quickLook}
      flag={
        lot.isOnBlock ? (
          <LotLifecycleStatusBadge badge={saleroomOnBlockBadge()} className="self-start" />
        ) : null
      }
      subtitle={lot.artistOrMedium}
      meta={
        <>
          <LotCardFigures
            estimate={lot.estimateValue}
            model={lot.cardLine}
            line={<CardPriceLine lot={lot} />}
          />
          <LotCardBidderState lotId={lot.id} lotHref={lot.href} lotTitle={lot.title} />
        </>
      }
      action={actions}
    />
  );

  return (
    <AdaptiveMediaFrame
      src={lot.imageUrl}
      objectFit={fit}
      slots={LOT_CARD_TIMER_SLOTS}
      className="flex h-full min-w-0 flex-col"
    >
      {tile}
    </AdaptiveMediaFrame>
  );
}
