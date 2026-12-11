import { artworkImageAlts } from "@auction/domain/artwork-alt";
import type { Lot } from "@auction/types";

/**
 * The alt text of each of a lot's pictures, written on the server where the page's view model is
 * built. A lot has no year field, so the sentence is title, artist (from the artist registry) and
 * medium; staff-written alt text, where there is any, wins.
 */
export function lotImageAlts(
  lot: Pick<Lot, "title" | "medium" | "images"> & {
    marketingDetails?: Pick<Lot["marketingDetails"], "imageAlts">;
  },
  artistName: string | null | undefined,
): string[] {
  return artworkImageAlts(
    { title: lot.title, artist: artistName, medium: lot.medium },
    lot.images.length,
    lot.marketingDetails?.imageAlts,
  );
}
