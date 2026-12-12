import "server-only";

import { PAGE_COVERS_TAG } from "@/lib/data/cache-tags";
import { getPublicLotById } from "@/lib/data/http/public-catalogue.server";
import { getServerApiBase } from "@/lib/data/http/server-api-base";
import { formatMoney } from "@/lib/format-currency";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import { lotChargeCurrency } from "@/lib/money/currency";
import { type CoverCreditLot, resolvePageCover } from "@auction/domain";
import {
  PAGE_COVER_KEYS,
  PAGE_COVER_LOOKS,
  type PageCoverKey,
  type PageCoverPick,
} from "@auction/types";
import { z } from "zod";
import { PLAIN_COVER, type PageTitleCover, toPageTitleCover } from "./page-title-cover";

/** The API caches the read for a minute; so does this one, and staff changes drop it by tag. */
const REVALIDATE_SECONDS = 60;

const unit = z.number().min(0).max(1);

const pickSchema = z.object({
  pageKey: z.enum(PAGE_COVER_KEYS),
  imageKey: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  focal: z.object({ x: unit, y: unit }),
  phoneCrop: z.object({ x: unit, y: unit, width: unit, height: unit }).nullable(),
  look: z.enum(PAGE_COVER_LOOKS),
  creditLotId: z.string().nullable(),
  alt: z.string().nullable(),
});

const bodySchema = z.object({ data: z.array(pickSchema) });

async function readPick(key: PageCoverKey): Promise<PageCoverPick | null> {
  const res = await fetch(`${getServerApiBase()}/page-covers`, {
    next: { revalidate: REVALIDATE_SECONDS, tags: [PAGE_COVERS_TAG] },
  });
  if (!res.ok) return null;
  const parsed = bodySchema.safeParse(await res.json().catch(() => null));
  return parsed.success ? (parsed.data.data.find((pick) => pick.pageKey === key) ?? null) : null;
}

/** The credited lot as the cover's credit line names it; null unless it sold, so none is invented. */
async function readCreditLot(lotId: string): Promise<CoverCreditLot | null> {
  const lot = await getPublicLotById(lotId);
  // A lot with no number has no line to print, so it is not credited.
  if (!lot || lot.lotNumber === null || lot.status !== "ended" || !lotWasSold(lot)) return null;
  return {
    id: lot.id,
    title: lot.title,
    lotNumber: lot.lotNumber,
    soldPrice: lot.currentPrice,
    currency: lotChargeCurrency(lot),
  };
}

/**
 * The cover for one of Bid's staff-picked pages (About, Private sales), through the shared cover
 * rule. Never throws: a read that fails is the plain title, which every page can show. The credit
 * lot is read only when staff named one.
 */
export async function loadPageCover(page: PageCoverKey): Promise<PageTitleCover> {
  try {
    const staffPick = await readPick(page);
    const staffPickCreditLot = staffPick?.creditLotId
      ? await readCreditLot(staffPick.creditLotId).catch(() => null)
      : null;
    const resolved = resolvePageCover(
      {
        page: { kind: "general", page },
        staffPick,
        staffPickCreditLot,
        departmentImageKey: null,
        latestSoldLot: null,
      },
      { money: (amount, currency) => formatMoney(amount, currency) },
    );
    return toPageTitleCover(resolved);
  } catch (error) {
    console.error(`[page cover ${page}] load failed`, error);
    return PLAIN_COVER;
  }
}
