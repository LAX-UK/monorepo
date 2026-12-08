import { isPublicCatalogLot, isPublicCatalogSale } from "@/lib/catalog/public-catalog-visibility";
import type { HomeComingUpLayout, HomeLotStrip } from "@/lib/home-sections/types";
import { lotPath } from "@/lib/seo/url";
import type { Lot, Sale } from "@auction/types";

/** A tile's accessible name: "Lot 12, Harbour at First Light", or the title alone with no number. */
function stripLotLabel(lot: Lot): string {
  return lot.lotNumber != null ? `Lot ${lot.lotNumber}, ${lot.title}` : lot.title;
}

/** A strip is worth drawing from four pictures; fewer and the card shows none, never a gap. */
export const STRIP_MIN_LOTS = 4;
/** At most this many from one department while other departments still have lots to give. */
export const STRIP_PER_DEPARTMENT = 2;
const STRIP_SHOWN = { row: 4, feature: 5 } as const;

/** Lots a sale card may preview: on sale or coming up, never sold, withdrawn or draft. */
const PREVIEW_STATUSES: ReadonlySet<Lot["status"]> = new Set(["active", "scheduled"]);

function lowEstimate(lot: Lot): number {
  const low = Number.parseFloat(lot.marketingDetails?.estimate?.low ?? "");
  return Number.isFinite(low) ? low : 0;
}

function lotNumberOf(lot: Lot): number {
  return lot.lotNumber ?? Number.MAX_SAFE_INTEGER;
}

/**
 * The order a strip reads in: the lots staff featured first (in the order they set), then the
 * highest low estimate, then catalogue order.
 */
function stripOrder(lots: readonly Lot[], featuredLotIds: readonly string[]): Lot[] {
  const rank = new Map(featuredLotIds.map((id, index) => [id, index]));
  return [...lots].sort((a, b) => {
    const fa = rank.get(a.id);
    const fb = rank.get(b.id);
    if (fa !== undefined || fb !== undefined) {
      if (fa === undefined) return 1;
      if (fb === undefined) return -1;
      return fa - fb;
    }
    return lowEstimate(b) - lowEstimate(a) || lotNumberOf(a) - lotNumberOf(b);
  });
}

/** Takes `limit` lots in order, at most `cap` per department; a short list is topped up in order. */
function capByDepartment(
  ordered: readonly Lot[],
  limit: number,
  cap: number,
  departmentOf: (lot: Lot) => string,
): Lot[] {
  const perDepartment = new Map<string, number>();
  const chosen: Lot[] = [];
  for (const lot of ordered) {
    if (chosen.length >= limit) break;
    const dept = departmentOf(lot);
    const used = perDepartment.get(dept) ?? 0;
    if (used >= cap) continue;
    perDepartment.set(dept, used + 1);
    chosen.push(lot);
  }
  if (chosen.length < limit) {
    for (const lot of ordered) {
      if (chosen.length >= limit) break;
      if (!chosen.includes(lot)) chosen.push(lot);
    }
  }
  // Back into the order they were ranked in.
  return ordered.filter((lot) => chosen.includes(lot));
}

export type StripInput = {
  /** Fewest photographed lots that make a strip; a coming-up card needs four, a live card three. */
  minLots?: number;
  /** Each tile carries its lot's page and name, for a strip whose tiles are their own links. */
  linkLots?: boolean;
  sale: Sale;
  /** The sale's lots, as read for the page. */
  lots: readonly Lot[];
  /** All the sale's lots, not just those read. */
  lotCount: number;
  layout: HomeComingUpLayout;
  /** Lots the cover, hang and rails already took: each lot appears once on the page. */
  claimed: ReadonlySet<string>;
  /** Names a lot's department (`departmentKeyOf`), so the cap counts departments, not categories. */
  departmentOf: (lot: Lot) => string;
};

/**
 * The lot preview strip of one sale card, or null. It shows only when the catalogue is out (the
 * sale is public) and at least four public lots with a photo are left after the lot pool took
 * its lots. A row card shows four and a "+N" tile for the rest; a feature card shows five.
 */
export function buildLotStrip({
  sale,
  lots,
  lotCount,
  layout,
  claimed,
  departmentOf,
  minLots = STRIP_MIN_LOTS,
  linkLots = false,
}: StripInput): HomeLotStrip | null {
  // The catalogue is out once the sale is open to the public, scheduled or live.
  if (sale.status !== "scheduled" && sale.status !== "active") return null;
  if (!isPublicCatalogSale(sale)) return null;
  const candidates = lots.filter(
    (lot) =>
      PREVIEW_STATUSES.has(lot.status) &&
      isPublicCatalogLot(lot, sale) &&
      Boolean(lot.images[0]) &&
      !claimed.has(lot.id),
  );
  if (candidates.length < minLots) return null;
  const chosen = capByDepartment(
    stripOrder(candidates, sale.featuredLotIds ?? []),
    STRIP_SHOWN[layout],
    STRIP_PER_DEPARTMENT,
    departmentOf,
  );
  return {
    lots: chosen.flatMap((lot) => {
      const src = lot.images[0];
      if (!src) return [];
      return [
        linkLots
          ? { id: lot.id, src, href: lotPath(lot), label: stripLotLabel(lot) }
          : { id: lot.id, src },
      ];
    }),
    // The "+N" tile counts lots past the four a row shows; a shorter strip has no such tile.
    moreCount:
      layout === "row" && chosen.length >= STRIP_SHOWN.row
        ? Math.max(0, lotCount - STRIP_SHOWN.row)
        : 0,
  };
}
