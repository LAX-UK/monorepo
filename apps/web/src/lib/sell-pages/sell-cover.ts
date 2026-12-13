import { lotSoldForWithPremium } from "@/lib/lot-card/lot-card-line";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import { lotChargeCurrency } from "@/lib/money/currency";
import { formatMoney } from "@/lib/ui/format";
import {
  type CoverCreditLot,
  type CoverPage,
  type CoverSoldLot,
  type ResolvedPageCover,
  resolvePageCover,
} from "@auction/domain";
import type { Lot, PageCoverPick } from "@auction/types";

/** The fields of a lot a cover reads; a public lot view carries them too. */
type CoverLotSource = Pick<
  Lot,
  "id" | "title" | "lotNumber" | "currentPrice" | "buyerPremiumRate" | "images"
> &
  Partial<Pick<Lot, "checkoutPricing" | "imageAssets" | "status">> & {
    hasWinner?: boolean | undefined;
    resultPending?: boolean | undefined;
    atgSaleState?: unknown;
  };

/** The shared money formatter, handed to the cover rule so it stays free of display code. */
export const COVER_FORMATTERS = { money: formatMoney };

/**
 * A sold lot as the credit line names it. A lot with no number cannot be named ("Lot 12"), and
 * one run on ATG has no LAX price to credit, so neither gives a credit.
 */
export function creditLotOf(lot: CoverLotSource | null): CoverCreditLot | null {
  if (!lot || lot.lotNumber == null || lot.atgSaleState !== undefined) return null;
  if (lot.status !== undefined && lot.status !== "ended") return null;
  if (!lotWasSold(lot)) return null;
  return {
    id: lot.id,
    title: lot.title,
    lotNumber: lot.lotNumber,
    soldPrice: lotSoldForWithPremium(lot, null),
    currency: lotChargeCurrency({}),
  };
}

/**
 * The most recent sold lot with a picture and a number, for a cover with no staff picture. Lots
 * arrive most recently sold first; the first one that can be credited wins.
 */
export function latestSoldCoverLot(lots: readonly Lot[]): CoverSoldLot | null {
  for (const lot of lots) {
    const key = lot.images[0];
    const credit = creditLotOf(lot);
    if (!key || !credit) continue;
    const asset = lot.imageAssets?.[0];
    return {
      ...credit,
      image: { key, width: asset?.width ?? null, height: asset?.height ?? null },
    };
  }
  return null;
}

/** What the page title shows for a resolved cover: a look, a picture and a credit line. */
export type CoverTitleView =
  | { look: "plain" }
  | {
      look: "photo" | "object";
      src: string;
      alt: string;
      credit: { text: string; href: string } | null;
    };

/**
 * The resolved cover as the title takes it. A picture whose address cannot be built (no media
 * base configured) gives the plain title, never a broken frame. A photo is mood behind the title
 * and has no description of its own; an object is the subject, so with no description from staff
 * it takes the page title as its alt text.
 */
export function coverTitleView(cover: ResolvedPageCover, pageTitle: string): CoverTitleView {
  if (cover.look === "plain") return { look: "plain" };
  const src = resolveMediaSrc(cover.image.key);
  if (!src) return { look: "plain" };
  const fallbackAlt = cover.look === "object" ? pageTitle : "";
  return { look: cover.look, src, alt: cover.alt ?? fallbackAlt, credit: cover.credit };
}

/** What a selling page knows when it asks for its cover. */
export type SellCoverInput = {
  page: CoverPage;
  /** The page's title, which describes an object cover that staff gave no description. */
  title: string;
  staffPick: PageCoverPick | null;
  /** The lot the staff pick credits, as the public read gave it. */
  staffPickLot: CoverLotSource | null;
  /** The department's own picture (its category's hero image). */
  departmentImageKey: string | null;
  /** Sold lots, most recent first, from which an automatic cover picks. */
  soldLots: readonly Lot[];
};

/** The selling page's cover, by the one rule in the domain, shaped for the page title. */
export function sellCoverView(input: SellCoverInput): CoverTitleView {
  const cover = resolvePageCover(
    {
      page: input.page,
      staffPick: input.staffPick,
      staffPickCreditLot: creditLotOf(input.staffPickLot),
      departmentImageKey: input.departmentImageKey,
      latestSoldLot: latestSoldCoverLot(input.soldLots),
    },
    COVER_FORMATTERS,
  );
  return coverTitleView(cover, input.title);
}
