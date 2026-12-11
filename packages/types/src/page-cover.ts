import type { UnitPoint, UnitRect } from "./sale-cover.js";

/**
 * The LAX Bid content pages whose cover picture staff choose. Every other page that carries a
 * cover (a department page) takes its picture from the department or its latest sold lot.
 */
export const PAGE_COVER_KEYS = ["sell", "about", "private_sales"] as const;
export type PageCoverKey = (typeof PAGE_COVER_KEYS)[number];

export function isPageCoverKey(value: string): value is PageCoverKey {
  return (PAGE_COVER_KEYS as readonly string[]).includes(value);
}

/**
 * How a cover picture is shown: `photo` fills the band edge to edge around its focal point;
 * `object` shows the whole picture, uncropped, beside the title.
 */
export const PAGE_COVER_LOOKS = ["photo", "object"] as const;
export type PageCoverLook = (typeof PAGE_COVER_LOOKS)[number];

/** The longest description of a cover picture the table keeps. */
export const PAGE_COVER_ALT_MAX_LENGTH = 300;

/** What the public reads and the staff screen hold for a page's chosen cover picture. */
export type PageCoverPick = {
  pageKey: PageCoverKey;
  /** Storage key of a picture uploaded to LAX. */
  imageKey: string;
  /** The picture's stored size, so the cover is drawn without a layout shift. */
  width: number;
  height: number;
  focal: UnitPoint;
  /** The part of the picture that must stay in frame on a phone, or null for the whole crop. */
  phoneCrop: UnitRect | null;
  look: PageCoverLook;
  /** The sold lot the picture comes from, so the cover can credit it; null for any other picture. */
  creditLotId: string | null;
  /** What the picture shows, for people who cannot see it; null when a credit line names the lot. */
  alt: string | null;
};

/** A staff screen's row: the pick plus when and by whom it was last changed. */
export type AdminPageCover = PageCoverPick & { updatedAt: string; updatedBy: string | null };
