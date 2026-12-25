import "server-only";

import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { bidCeilingViewSchema } from "@auction/validators";

export type BidCeilingView = import("@auction/validators").BidCeilingView;
export type BidCeilingLoad = { ok: true; view: BidCeilingView } | { ok: false };

async function load(path: string): Promise<BidCeilingLoad> {
  const res = await authedServerFetch(path, { method: "GET" }).catch(() => null);
  if (!res?.ok) return { ok: false };
  const body: unknown = await res.json().catch(() => null);
  const parsed = bidCeilingViewSchema.safeParse(
    body && typeof body === "object" && "data" in body ? body.data : null,
  );
  return parsed.success ? { ok: true, view: parsed.data } : { ok: false };
}

/** A lot's bid ceiling as staff see it: its own override, and what applies. */
export function getServerLotBidCeiling(lotId: string): Promise<BidCeilingLoad> {
  return load(`/admin/lots/${encodeURIComponent(lotId)}/bid-ceiling`);
}

/** A sale's bid ceiling as staff see it. */
export function getServerSaleBidCeiling(saleId: string): Promise<BidCeilingLoad> {
  return load(`/admin/sales/${encodeURIComponent(saleId)}/bid-ceiling`);
}

/** The platform default bid ceiling (administrators only). */
export function getServerPlatformBidCeiling(): Promise<BidCeilingLoad> {
  return load("/admin/settings/bidding");
}
