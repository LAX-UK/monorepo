import { formatMoney } from "@/lib/format-currency";
import { PLATFORM_DEFAULT_CURRENCY } from "@/lib/money/currency";
import {
  type CoverSoldLot,
  type ResolvedPageCover,
  isCreditableCoverLot,
  resolvePageCover,
} from "@auction/domain";
import type { Lot } from "@auction/types";

/**
 * The latest sold lot with a picture, as the cover resolver wants it. `lots` is newest first. A
 * lot with no lot number cannot be named in the credit line, so it is passed over.
 */
export function latestSoldCoverLot(lots: readonly Lot[]): CoverSoldLot | null {
  for (const lot of lots) {
    const key = lot.images[0];
    if (!key || lot.lotNumber == null) continue;
    if (!isCreditableCoverLot({ status: lot.status, hasWinner: lot.hasWinner === true })) continue;
    return {
      id: lot.id,
      title: lot.title,
      lotNumber: lot.lotNumber,
      soldPrice: lot.checkoutPricing?.totalMajor ?? null,
      currency: PLATFORM_DEFAULT_CURRENCY,
      image: { key, width: null, height: null },
    };
  }
  return null;
}

/**
 * What a department's title shows. No staff pick exists for a department yet (the picture staff
 * choose per page covers the sell, about and private sales pages), so the order is the
 * department's own picture, then the latest sold lot, then a plain title.
 */
export function departmentCover(input: {
  slug: string;
  heroImageKey: string | null;
  soldLots: readonly Lot[];
}): ResolvedPageCover {
  return resolvePageCover(
    {
      page: { kind: "department", slug: input.slug },
      staffPick: null,
      staffPickCreditLot: null,
      departmentImageKey: input.heroImageKey,
      latestSoldLot: latestSoldCoverLot(input.soldLots),
    },
    { money: (amount, currency) => formatMoney(amount, currency) },
  );
}
