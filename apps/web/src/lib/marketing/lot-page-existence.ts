import "server-only";

import { getPublicLotById } from "@/lib/data/http/public-catalogue.server";
import {
  getServerWithdrawnLot,
  withdrawnLotPageExists,
} from "@/lib/lot-page/load-withdrawn-lot.server";
import { ensureCanonicalLotSlug } from "@/lib/marketing/lot-canonical-slug";
import { staffPreviewLot } from "@/lib/marketing/staff-catalogue-preview.server";
import { notFound } from "next/navigation";

/*
 * The lot route's 404 check (see `detail-page-existence.ts` for why it runs in the layout). Kept
 * in its own module so the lot route's server render stays session-free (CO-7).
 */

/**
 * A lot page exists for a lot the public may see, and for a withdrawn lot, which keeps its page.
 * Both are read without the session; a lot only staff may see is checked with it afterwards.
 *
 * A lot asked for under another slug, withdrawn ones included, is sent to its own address here
 * too: a redirect made inside the page, below the loading shell, is a streamed 200 with a meta
 * refresh, not a 308. `searchParams` are the request's, which a layout cannot read itself.
 */
export async function requireLotPage(
  lotId: string,
  slug?: string,
  searchParams: Record<string, string | string[] | undefined> = {},
): Promise<void> {
  // Throws on a failed read; null means 404 or withdrawn.
  const lot = await getPublicLotById(lotId);
  if (lot) {
    if (slug !== undefined) ensureCanonicalLotSlug(slug, lot, searchParams);
    return;
  }
  if ((await withdrawnLotPageExists(lotId)) === "exists") {
    const withdrawn = await getServerWithdrawnLot(lotId);
    if (withdrawn && slug !== undefined) ensureCanonicalLotSlug(slug, withdrawn, searchParams);
    return;
  }
  if (await staffPreviewLot(lotId)) return;
  notFound();
}
