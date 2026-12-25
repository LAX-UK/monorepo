"use client";

import { MediaImage } from "@/components/ui/media-image";
import { MediaPlaceholder } from "@/components/ui/media-placeholder";
import { ViewLargerButton } from "@auction/marketing-ui/view-larger-button";
import type { NamedGalleryImage } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import { ZoomIn } from "lucide-react";
import type { MouseEvent } from "react";

export const NO_IMAGE_LABEL = "No image yet";

/** What every presentation of a lot's pictures is given by the container. */
export type LotMediaViewProps = {
  title: string;
  images: NamedGalleryImage[];
  index: number;
  onIndexChange: (index: number) => void;
  /**
   * Opens the full-screen viewer, with zoom, at a picture (the current one by default). `from` is
   * the control that was pressed: the viewer grows from its picture (see `pictureFor`) and focus
   * returns to it. Left out, the largest picture on the page is used.
   */
  onOpenViewer: (index?: number, from?: HTMLElement | null) => void;
  /** The word for the strip of thumbnails; null where there is none. */
  stripLabel: string | null;
};

/** The plain ground a studio-lit piece sits on (shared with the lot cards). */
export const STUDIO_GROUND = "bg-[var(--color-studio-ground)]";

/** The stage box: edge to edge on a phone, rounded and square on a desk. */
export const STAGE_BOX = "relative -mx-4 md:mx-0 md:rounded-xl";

export function ViewerButton({
  onClick,
  zoom = false,
  className,
}: {
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  zoom?: boolean;
  className?: string;
}) {
  const placed = cn("absolute right-4 bottom-4", className);
  if (!zoom) return <ViewLargerButton onClick={onClick} className={placed} />;
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<ZoomIn aria-hidden />}
      onClick={onClick}
      aria-haspopup="dialog"
      className={placed}
    >
      Zoom
    </Button>
  );
}

export function EmptyStage({ title, className }: { title: string; className?: string }) {
  return (
    <div className={cn(STAGE_BOX, "aspect-[5/4] md:aspect-square", className)}>
      <MediaPlaceholder fill label={NO_IMAGE_LABEL} title={title} className="md:rounded-xl" />
    </div>
  );
}

/**
 * The strip of thumbnails under a stage: a button for each picture, the current one ringed. The
 * label names the strip for assistive technology ("Angles", "Pages").
 */
export function LotMediaStrip({
  images,
  index,
  onSelect,
  label,
  fit,
}: {
  images: NamedGalleryImage[];
  index: number;
  onSelect: (index: number) => void;
  label: string | null;
  fit: "contain" | "cover";
}) {
  if (!label || images.length < 2) return null;
  const noun = label === "Pages" ? "Page" : "Image";
  return (
    <ul className="mt-3 flex list-none gap-2 overflow-x-auto p-0 pb-1" aria-label={label}>
      {images.map((image, i) => (
        <li key={image.src}>
          <Button
            variant="ghost"
            aria-label={`${noun} ${i + 1} of ${images.length}`}
            aria-current={i === index ? "true" : undefined}
            onClick={() => onSelect(i)}
            className={cn(
              "size-16 overflow-hidden rounded-md bg-lax-paper hover:bg-lax-paper",
              fit === "contain" ? "p-2.5" : "p-0",
              "ring-1 ring-lax-line ring-inset hover:ring-lax-line-hover",
              "aria-[current=true]:ring-2 aria-[current=true]:ring-lax-fg",
            )}
          >
            <span className="relative block size-full">
              <MediaImage
                src={image.src}
                // alt: thumbnail inside a button already named by its position
                alt=""
                sizes="64px"
                className="overflow-visible"
                imgClassName={fit === "contain" ? "object-contain" : "object-cover"}
              />
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
