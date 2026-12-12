import "server-only";

import { getPublicPageCover } from "@/lib/data/http/page-covers.server";
import { getPublicLotById } from "@/lib/data/http/public-catalogue.server";
import { type CoverTitleView, sellCoverView } from "@/lib/sell-pages/sell-cover";
import type { Lot } from "@auction/types";

/**
 * The cover of /sell: the picture staff chose (credited to its lot when it names one), else the
 * latest sold lot, else the plain title. Any failure, a failed read or a value the cover cannot
 * be built from, is a plain cover, never an error on the page.
 *
 * The sold lots arrive as a promise so the staff pick is read while they load; the page does not
 * wait for the sold lots before it starts on the cover.
 */
export async function loadSellCover(
  soldLots: Promise<readonly Lot[]>,
  title: string,
): Promise<CoverTitleView> {
  try {
    const staffPick = await getPublicPageCover("sell");
    const staffPickLot = staffPick?.creditLotId
      ? await getPublicLotById(staffPick.creditLotId).catch(() => null)
      : null;
    return sellCoverView({
      page: { kind: "general", page: "sell" },
      title,
      staffPick,
      staffPickLot,
      departmentImageKey: null,
      soldLots: await soldLots,
    });
  } catch {
    return { look: "plain" };
  }
}
