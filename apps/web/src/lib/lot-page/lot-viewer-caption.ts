import { lotSizeLabel } from "@/lib/lot-page/lot-size-label";
import type { ViewerCaption } from "@auction/marketing-ui/artwork-viewer";

type CaptionLot = {
  title: string;
  /** Who made the work; left out for an object. */
  artist?: string | null | undefined;
  medium?: string | null | undefined;
  dimensions?: string | null | undefined;
};

function text(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * The caption the full-screen viewer shows for a lot, built the same way wherever the viewer
 * opens from: "Title, by Artist · medium · size", or for an object with no artist
 * "Steel diver's wristwatch · Stainless steel, 40 mm". Lots have no year field, so the caption
 * carries none. Parts a lot lacks are left out.
 */
export function lotViewerCaption(lot: CaptionLot): ViewerCaption {
  const artist = text(lot.artist);
  const medium = text(lot.medium);
  const size = lotSizeLabel(lot.dimensions) ?? undefined;
  return {
    title: lot.title,
    ...(artist ? { artist } : {}),
    ...(medium ? { medium } : {}),
    ...(size ? { size } : {}),
  };
}
