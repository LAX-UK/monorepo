import "server-only";

import { getPublicPageCover } from "@/lib/data/http/page-covers.server";
import { getPublicLotById } from "@/lib/data/http/public-catalogue.server";
import { type CoverTitleView, sellCoverView } from "@/lib/sell-pages/sell-cover";
import type { Lot } from "@auction/types";

/**
 * The cover of /sell: the picture staff chose (credited to its lot when it names one), else the
 * latest sold lot, else the plain title. A failed read of either is a cover without it.
 */
export async function loadSellCover(soldLots: readonly Lot[]): Promise<CoverTitleView> {
  const staffPick = await getPublicPageCover("sell");
  const staffPickLot = staffPick?.creditLotId
    ? await getPublicLotById(staffPick.creditLotId).catch(() => null)
    : null;
  return sellCoverView({
    page: { kind: "general", page: "sell" },
    staffPick,
    staffPickLot,
    departmentImageKey: null,
    soldLots,
  });
}
