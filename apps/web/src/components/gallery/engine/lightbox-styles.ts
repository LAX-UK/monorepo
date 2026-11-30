import type { SlotStyles } from "yet-another-react-lightbox";

/**
 * Slot styles every lightbox adapter uses, so the viewers cannot drift apart. The backdrop is
 * opaque black: the viewer is a full-screen takeover, and any show-through puts the page's
 * headings and pictures behind the artwork.
 */
export const LIGHTBOX_STYLES = {
  container: { backgroundColor: "rgb(0 0 0)" },
} as const satisfies SlotStyles;
