import type { SaleHeroVM } from "@/components/sections/saleroom/view-models";
import { formatOpenLotsLabel } from "@/lib/saleroom/open-lots-label";
import type { PublicSaleroomSessionStatus } from "@/lib/saleroom/public-session-status";
import {
  isSaleroomSessionActive,
  isSaleroomSessionLive,
} from "@/lib/saleroom/public-session-status";
import { toSaleCountdownEndIso } from "@auction/validators";

export type SaleroomHeroLotRef = {
  id: string;
  lotNumber: number | null;
  title: string;
};

export function resolveSaleroomHeroLiveTrailing(
  hero: Pick<SaleHeroVM, "isLive" | "liveLotsCount" | "itemsLabel" | "external">,
  opts: {
    liveSession: PublicSaleroomSessionStatus | null;
    catalogLotRefs: SaleroomHeroLotRef[];
  },
): string {
  const { liveSession, catalogLotRefs } = opts;
  // The lot on the block, while the floor is live (a paused floor names none).
  const onBlockId =
    liveSession && isSaleroomSessionLive(liveSession.status) ? liveSession.currentLotId : null;
  // Named by the room's own read, so a long catalogue's later page still finds it; the page's
  // lots are only a fallback. The count is the sale's, not the page's.
  const named = liveSession?.currentLot?.id === onBlockId ? liveSession?.currentLot : null;
  const onBlockLot =
    onBlockId == null ? undefined : (named ?? catalogLotRefs.find((l) => l.id === onBlockId));
  if (onBlockLot) {
    const lotNum = onBlockLot.lotNumber != null ? `Lot ${onBlockLot.lotNumber}` : onBlockLot.title;
    return `· ${lotNum} on the block · ${hero.itemsLabel}`;
  }

  // An ATG-run sale keeps its count of lots in every phase; the lots close on ATG.
  if (hero.external) return hero.external.lotsLabel ?? "";

  if (hero.isLive && typeof hero.liveLotsCount === "number" && hero.liveLotsCount > 0) {
    // Open lots are the ones open for bids now, which is not the sale's "Total lots": say so.
    return `· ${formatOpenLotsLabel(hero.liveLotsCount)}`;
  }

  return "";
}

export function resolveHeroCountdownEnd(
  hero: Pick<SaleHeroVM, "status" | "startTime" | "endTime" | "deliveryMode">,
  now = new Date(),
): string | null {
  if (hero.status === "active") {
    // `hero` already has the fields the countdown reads; its status is narrowed to "active" here.
    return toSaleCountdownEndIso(hero as typeof hero & { status: "active" }, { now }) ?? null;
  }
  if (hero.status === "scheduled") return hero.startTime;
  return null;
}

/** A hero figure: its label, its value and, rarely, a quiet note beside the value. */
export type SaleroomHeroStat = readonly [label: string, value: string, note?: string];

export function buildSaleroomHeroStats(
  hero: Pick<
    SaleHeroVM,
    | "itemsLabel"
    | "lotCount"
    | "withdrawnNote"
    | "estimatedTotalLabel"
    | "registeredBidderCount"
    | "external"
  >,
): readonly SaleroomHeroStat[] {
  // A sale announced before its lots are online has no count worth showing; a sale run on ATG
  // already shows its count beside the state pill.
  const stats: SaleroomHeroStat[] =
    hero.lotCount > 0 && !hero.external
      ? [
          hero.withdrawnNote
            ? ["Total lots", hero.itemsLabel, hero.withdrawnNote]
            : ["Total lots", hero.itemsLabel],
        ]
      : [];
  if (hero.estimatedTotalLabel) {
    stats.push(["Est. total", hero.estimatedTotalLabel]);
  }
  if (typeof hero.registeredBidderCount === "number" && hero.registeredBidderCount > 0) {
    stats.push([
      "Registered",
      hero.registeredBidderCount === 1 ? "1 bidder" : `${hero.registeredBidderCount} bidders`,
    ]);
  }
  return stats;
}

export const SALEROOM_HERO_LIVE_BADGE_LABEL = "Live now";

/**
 * Whether the hero badge reads "Live now". A sale whose saleroom is running is live whatever its
 * scheduled start says, so the badge follows the same session status as the "Saleroom live" strip
 * rather than the clock ("Opens Mon 16 Nov" while the floor is already open). A paused floor
 * still reads "Live now": the sale is in session, and the live lot banner says it is paused.
 */
export function isSaleroomHeroLiveNow(
  status: SaleHeroVM["status"],
  liveSession: PublicSaleroomSessionStatus | null | undefined,
): boolean {
  return (
    status === "scheduled" && liveSession != null && isSaleroomSessionActive(liveSession.status)
  );
}
