import {
  type PageCoverKey,
  type PageCoverLook,
  type PageCoverPick,
  type UnitPoint,
  type UnitRect,
  lotPath,
} from "@auction/types";
import { type DepartmentDisplayStyle, departmentBySlug } from "./departments.js";

/** A picture narrower than this looks soft as a photo cover; staff are offered the object look. */
export const PAGE_COVER_PHOTO_MIN_WIDTH = 2000;

/** The middle of a picture, for a cover whose picture carries no focal point of its own. */
const CENTRE: UnitPoint = { x: 0.5, y: 0.5 };

/** What a general page shows when staff have chosen no picture. */
export const PAGE_COVER_FALLBACKS = ["latest_sold_lot", "plain"] as const;
export type PageCoverFallback = (typeof PAGE_COVER_FALLBACKS)[number];

/**
 * The one place that says what each staff-picked page shows without a pick. The resolver follows
 * it, and the staff screen reads it to tell staff what a page shows now.
 */
export const PAGE_COVER_FALLBACK: Record<PageCoverKey, PageCoverFallback> = {
  sell: "latest_sold_lot",
  about: "plain",
  private_sales: "plain",
};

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
  /** What the buyer paid, in major units ("1200.00"), as the lot's wall label prints it; null when unknown. */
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
      /**
       * What the picture shows, for people who cannot see it. Null only where the visible credit
       * names the work, or where a photo cover carries no description.
       */
      alt: string | null;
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

/**
 * Whether a lot may be named in a cover's credit line: it ended with a winning bidder. A lot run
 * on ATG stays a draft here, and a withdrawn or unsold lot has no winner, so none of them qualify.
 */
export function isCreditableCoverLot(lot: {
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  hasWinner: boolean;
}): boolean {
  return lot.status === "ended" && lot.hasWinner;
}

function creditFor(lot: CoverCreditLot | null, format: CoverFormatters): CoverCredit | null {
  if (!lot || lot.soldPrice === null) return null;
  return {
    text: `Lot ${lot.lotNumber} · ${lot.title} · Sold for ${format.money(lot.soldPrice, lot.currency)}`,
    href: lotPath(lot),
  };
}

/** A department outside the fourteen has no known display style, so its picture is shown as an object. */
function departmentPictureLook(slug: string): PageCoverLook {
  const department = departmentBySlug(slug);
  return department ? DEPARTMENT_PICTURE_LOOK[department.displayStyle] : "object";
}

/** What a department is called, for the words that describe its picture; an unknown one by its slug. */
function departmentName(slug: string): string {
  return departmentBySlug(slug)?.label ?? slug;
}

/** The latest sold lot, where the page's fallback allows one: a department, or a page that names it. */
function automaticLot(input: ResolvePageCoverInput): CoverSoldLot | null {
  if (input.page.kind === "general" && PAGE_COVER_FALLBACK[input.page.page] !== "latest_sold_lot") {
    return null;
  }
  return input.latestSoldLot;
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
      alt: staffPick.alt,
    };
  }

  if (input.page.kind === "department" && input.departmentImageKey) {
    const look = departmentPictureLook(input.page.slug);
    return {
      look,
      image: { key: input.departmentImageKey, width: null, height: null },
      focal: CENTRE,
      crop: null,
      credit: null,
      // An object cover stands beside the title as a picture of its own, so it says what it shows.
      alt: look === "object" ? departmentName(input.page.slug) : null,
    };
  }

  const lot = automaticLot(input);
  if (lot) {
    const credit = creditFor(lot, format);
    return {
      look: "object",
      image: lot.image,
      focal: CENTRE,
      crop: null,
      credit,
      // The credit line names the work in words; with no credit the picture names it itself.
      alt: credit ? null : lot.title,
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
