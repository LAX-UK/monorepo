import {
  type PageCoverKey,
  type PageCoverLook,
  type PageCoverPick,
  type UnitPoint,
  type UnitRect,
  lotPath,
} from "@auction/types";
import { type DepartmentDisplayStyle, departmentDisplayStyle } from "./departments.js";

/** A picture narrower than this looks soft as a photo cover; staff are offered the object look. */
export const PAGE_COVER_PHOTO_MIN_WIDTH = 2000;

/** The middle of a picture, for a cover whose picture carries no focal point of its own. */
const CENTRE: UnitPoint = { x: 0.5, y: 0.5 };

/** What a page asks for: a general page staff pick for, or a department's own page. */
export type CoverPage =
  | { kind: "general"; page: PageCoverKey }
  | { kind: "department"; slug: string };

/** A picture on a cover. The size is absent when it was never measured (a department picture). */
export type CoverImage = { key: string; width: number | null; height: number | null };

/** A sold lot as the credit line names it. */
export type CoverCreditLot = {
  id: string;
  title: string;
  lotNumber: string | number;
  /** The hammer price in major units ("1200.00"), or null when the lot has no sold price. */
  soldPrice: string | null;
  currency: string;
};

/** A sold lot with a picture, which an automatic cover may show. */
export type CoverSoldLot = CoverCreditLot & { image: CoverImage };

export type CoverCredit = { text: string; href: string };

export type ResolvedPageCover =
  | {
      look: PageCoverLook;
      image: CoverImage;
      focal: UnitPoint;
      crop: UnitRect | null;
      credit: CoverCredit | null;
    }
  | { look: "plain" };

export type ResolvePageCoverInput = {
  page: CoverPage;
  /** The picture staff chose for the page, if any. */
  staffPick: PageCoverPick | null;
  /** The sold lot the staff pick credits, when it names one. */
  staffPickCreditLot: CoverCreditLot | null;
  /** The department's own picture (`categories.hero_image_key`); ignored for a general page. */
  departmentImageKey: string | null;
  /** The latest sold lot with a picture: in the department, or overall for the Sell page. */
  latestSoldLot: CoverSoldLot | null;
};

/** The shared money formatter, passed in so the rule stays free of display code. */
export type CoverFormatters = { money: (amount: string, currency: string) => string };

/** How a department's display style shows its own picture: flat art as a photo, the rest as an object. */
const DEPARTMENT_PICTURE_LOOK: Record<DepartmentDisplayStyle, PageCoverLook> = {
  wall: "photo",
  object: "object",
  product: "object",
  document: "object",
  /** Motor cars, until wide car photography exists. */
  showcase: "object",
};

function creditFor(lot: CoverCreditLot | null, format: CoverFormatters): CoverCredit | null {
  if (!lot || lot.soldPrice === null) return null;
  return {
    text: `Lot ${lot.lotNumber} · ${lot.title} · Sold for ${format.money(lot.soldPrice, lot.currency)}`,
    href: lotPath(lot),
  };
}

/**
 * The cover for a content page, in this order: the picture staff chose (with the look they
 * chose), then a department's own picture (a photo for flat art, an object for everything else),
 * then the latest sold lot with a picture (always an object, never a photo), and otherwise a
 * plain title. An automatic pick is never shown as a photo, because lot pictures are mostly
 * portrait or studio shots that a wide band would crop badly.
 */
export function resolvePageCover(
  input: ResolvePageCoverInput,
  format: CoverFormatters,
): ResolvedPageCover {
  const { staffPick } = input;
  if (staffPick) {
    return {
      look: staffPick.look,
      image: { key: staffPick.imageKey, width: staffPick.width, height: staffPick.height },
      focal: staffPick.focal,
      crop: staffPick.phoneCrop,
      credit: creditFor(input.staffPickCreditLot, format),
    };
  }

  if (input.page.kind === "department" && input.departmentImageKey) {
    return {
      look: DEPARTMENT_PICTURE_LOOK[departmentDisplayStyle(input.page.slug)],
      image: { key: input.departmentImageKey, width: null, height: null },
      focal: CENTRE,
      crop: null,
      credit: null,
    };
  }

  const lot = input.latestSoldLot;
  if (lot) {
    return {
      look: "object",
      image: lot.image,
      focal: CENTRE,
      crop: null,
      credit: creditFor(lot, format),
    };
  }

  return { look: "plain" };
}

/** What staff are told about a chosen picture, if anything. It is a warning, never a refusal. */
export type PageCoverPictureIssue = { code: "photo_below_min_width"; width: number; need: number };

/** A photo cover on a picture under 2000px wide looks soft; the object look suits it better. */
export function pageCoverPictureIssue(
  look: PageCoverLook,
  width: number,
): PageCoverPictureIssue | null {
  if (look !== "photo" || width >= PAGE_COVER_PHOTO_MIN_WIDTH) return null;
  return { code: "photo_below_min_width", width, need: PAGE_COVER_PHOTO_MIN_WIDTH };
}
