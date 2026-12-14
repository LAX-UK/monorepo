/**
 * The one list of short labels a placeholder may carry, so the same kind of picture is never
 * called two things. A label shows only on a frame 120px wide or more (see `MediaPlaceholder`);
 * thumbnails and round frames carry none, and an artist without a portrait gets initials
 * (`monogram`) instead.
 */
export const PLACEHOLDER_LABELS = {
  /** A lot's picture on Bid. */
  lot: "Lot artwork",
  /** A work on Shop and lax.art. */
  artwork: "Artwork",
  /** A sale's cover on Bid. */
  saleCover: "Auction cover",
  /** A sale's auction-day photography on Bid. */
  auctionDayPhotos: "Auction day photos",
  /** A room display with no picture for the lot (always on the dark tone). */
  roomDisplay: "No image",
} as const;

export type PlaceholderLabelKey = keyof typeof PLACEHOLDER_LABELS;

/** The narrowest frame, in CSS pixels, that shows a label. Narrower frames show the hatch only. */
export const PLACEHOLDER_LABEL_MIN_WIDTH_PX = 120;
