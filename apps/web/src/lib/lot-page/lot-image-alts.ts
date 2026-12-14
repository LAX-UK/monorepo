import { artworkImageAlts } from "@auction/marketing-ui/artwork-alt";
import type { Lot } from "@auction/types";

/**
 * The alt text of each of a lot's pictures, written on the server where the page's view model is
 * built. A lot has no year field, so the sentence is title, artist (from the artist registry) and
 * medium; staff-written alt text, where there is any, wins. `views` names each picture's view
 * (the two faces of a coin) when the lot is shown that way.
 */
export function lotImageAlts(
  lot: Pick<Lot, "title" | "medium" | "images"> & {
    marketingDetails?: Pick<Lot["marketingDetails"], "imageAlts">;
  },
  artistName: string | null | undefined,
  views?: readonly string[],
): string[] {
  return artworkImageAlts(
    { title: lot.title, artist: artistName, medium: lot.medium },
    lot.images.length,
    lot.marketingDetails?.imageAlts,
    views,
  );
}
