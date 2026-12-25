"use client";

import { toDayMediaSlides } from "@/components/artwork-viewer/day-media-slides";
import { MarketingCatalogGrid } from "@/components/marketing/marketing-catalog-grid";
import {
  DAY_GALLERY_INLINE_PREVIEW,
  dayGalleryGridAriaLabel,
  dayGalleryHasVideos,
  formatDayGallerySubtitle,
  splitDayGalleryPreview,
} from "@/components/sections/saleroom/day-gallery/day-gallery-config";
import { DayGalleryOverflowTile } from "@/components/sections/saleroom/day-gallery/day-gallery-overflow-tile";
import { DayGallerySectionHeader } from "@/components/sections/saleroom/day-gallery/day-gallery-section-header";
import {
  LazyDayGalleryViewAllSheet,
  preloadDayGalleryViewAllSheet,
} from "@/components/sections/saleroom/day-gallery/day-gallery-view-all-sheet.lazy";
import { DayMediaThumbnail } from "@/components/sections/saleroom/day-gallery/day-media-thumbnail";
import type { DayGalleryVM } from "@/components/sections/saleroom/view-models";
import {
  ArtworkViewerLazy,
  preloadArtworkViewer,
  useArtworkViewer,
} from "@auction/marketing-ui/artwork-viewer";
import type { SaleDayMedia } from "@auction/types";
import { cn } from "@auction/ui/lib/utils";
import { useMemo, useRef, useState } from "react";

type Props = {
  vm: DayGalleryVM;
  className?: string;
};

function previewBackgroundSrc(items: SaleDayMedia[]): string | null {
  const last = items.at(DAY_GALLERY_INLINE_PREVIEW - 1);
  if (!last) return null;
  if (last.mediaType === "video") return last.posterSrc ?? null;
  return last.src;
}

export function SaleroomDayGallery({ vm, className }: Props) {
  const viewer = useArtworkViewer();
  const slides = useMemo(
    () => toDayMediaSlides(vm.items, (i) => `${vm.saleTitle}, auction day photo ${i + 1}`),
    [vm.items, vm.saleTitle],
  );
  // The sheet mounts on the first open and stays, so its closing motion plays and focus returns.
  const [sheetMounted, setSheetMounted] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const { previewItems, overflowCount, total, showViewAll } = splitDayGalleryPreview(vm.items);
  const hasVideos = dayGalleryHasVideos(vm.items);
  const inlineCellCount = showViewAll ? previewItems.length + 1 : previewItems.length;

  // The control that opened the sheet; the viewer opened from the sheet returns focus to it.
  const sheetOpener = useRef<HTMLElement | null>(null);

  const openViewerAt = (index: number, picture?: HTMLElement | null) => {
    setSheetOpen(false);
    viewer.open(index, picture, picture ? undefined : sheetOpener.current);
  };

  const openSheet = (opener: HTMLElement) => {
    sheetOpener.current = opener;
    setSheetMounted(true);
    setSheetOpen(true);
  };

  return (
    <>
      <div className={cn("space-y-6", className)} aria-labelledby="auction-day-gallery-heading">
        <DayGallerySectionHeader
          subtitle={formatDayGallerySubtitle(total, hasVideos)}
          total={total}
          showViewAll={showViewAll}
          onViewAll={openSheet}
          onIntent={() => void preloadDayGalleryViewAllSheet()}
        />

        <MarketingCatalogGrid
          count={inlineCellCount}
          multi="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4"
          ariaLabel={dayGalleryGridAriaLabel(hasVideos)}
        >
          {previewItems.map((item, index) => (
            <DayMediaThumbnail
              key={`${item.src}-${index}`}
              item={item}
              index={index}
              total={total}
              saleTitle={vm.saleTitle}
              variant="inline"
              onIntent={() => void preloadArtworkViewer()}
              onClick={(picture) => openViewerAt(index, picture)}
            />
          ))}
          {overflowCount > 0 ? (
            <DayGalleryOverflowTile
              overflowCount={overflowCount}
              total={total}
              hasVideos={hasVideos}
              backgroundSrc={previewBackgroundSrc(vm.items)}
              onIntent={() => void preloadDayGalleryViewAllSheet()}
              onClick={openSheet}
            />
          ) : null}
        </MarketingCatalogGrid>
      </div>

      {sheetMounted ? (
        <LazyDayGalleryViewAllSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          items={vm.items}
          saleTitle={vm.saleTitle}
          onSelectIndex={(index) => openViewerAt(index)}
        />
      ) : null}

      <ArtworkViewerLazy
        {...viewer.viewerProps}
        slides={slides}
        caption={{ title: vm.saleTitle }}
        label={`${vm.saleTitle}, auction day`}
      />
    </>
  );
}
