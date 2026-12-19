"use client";

import { DayMediaThumbnail } from "@/components/sections/saleroom/day-gallery/day-media-thumbnail";
import type { SaleDayMedia } from "@auction/types";
import { Drawer, DrawerDescription, DrawerTitle } from "@auction/ui/lax/drawer";

export type DayGalleryViewAllSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: SaleDayMedia[];
  saleTitle: string;
  onSelectIndex: (index: number) => void;
};

export function DayGalleryViewAllSheet({
  open,
  onOpenChange,
  items,
  saleTitle,
  onSelectIndex,
}: DayGalleryViewAllSheetProps) {
  const total = items.length;
  const hasVideos = items.some((item) => item.mediaType === "video");
  const mediaNoun = hasVideos ? "photos and videos" : "photographs";

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      side="bottom"
      header={
        <div className="space-y-2 pr-12 text-left">
          <DrawerTitle className="font-label text-sm">All auction day media</DrawerTitle>
          <DrawerDescription className="text-sm">
            {total} {mediaNoun} for {saleTitle}
          </DrawerDescription>
        </div>
      }
    >
      <div className="grid grid-cols-3 gap-2 md:grid-cols-4 lg:grid-cols-5">
        {items.map((item, index) => (
          <DayMediaThumbnail
            key={`${item.src}-${index}`}
            item={item}
            index={index}
            total={total}
            saleTitle={saleTitle}
            variant="sheet"
            onClick={() => onSelectIndex(index)}
          />
        ))}
      </div>
    </Drawer>
  );
}
