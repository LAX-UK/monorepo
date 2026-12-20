import type { Lot } from "@auction/types";
import {
  type PublicCatalogSaleContext,
  isPublicCatalogLot,
  isPublicCatalogSale,
  isPublicLotStatus,
  isWithdrawnLot,
} from "@auction/validators";

// This file imports only from the shared packages, never from the public home page's code, so the
// admin Cover tab cannot change the chunks the public routes share.

/** Why a featured lot cannot show on the home page now. */
export type FeaturedLotIssue =
  | "notInSale"
  | "withdrawn"
  | "closed"
  | "notPublished"
  | "noPhoto"
  | "notRead";

/** The facts about a lot that the home sections' own predicates read. */
export type FeaturedLotFacts = Pick<Lot, "id" | "saleId" | "status" | "images">;

/** What the sale-level line says. At most one applies, the first in this order. */
export type FeaturedSaleLine =
  | { kind: "nothingFeatured" }
  | { kind: "oneCanHang" }
  | { kind: "catalogueNotPublic" }
  | { kind: "lotsCannotShow"; count: number };

export type FeaturedLotCheck = {
  lotId: string;
  /** Position in the featured list, from 1. */
  rank: number;
  /** In the order of {@link FEATURED_LOT_ISSUE_ORDER}; empty when the lot can show. */
  issues: FeaturedLotIssue[];
};

export type FeaturedLotReport = {
  lots: FeaturedLotCheck[];
  saleLine: FeaturedSaleLine | null;
};

export type FeaturedLotIssueOptions = {
  /** Lots the home page does not read for this sale (the preview knows them; the Cover tab does not). */
  unreadLotIds?: ReadonlySet<string>;
};

export const FEATURED_LOT_ISSUE_ORDER: readonly FeaturedLotIssue[] = [
  "notInSale",
  "withdrawn",
  "closed",
  "notPublished",
  "noPhoto",
  "notRead",
];

const ISSUE_LINES: Record<FeaturedLotIssue, string> = {
  notInSale: "No longer in this sale.",
  withdrawn: "Withdrawn. It will not show on the home page.",
  closed: "Closed. Only the cover and the wall can still show it.",
  notPublished: "Not published yet. It will show once it is.",
  noPhoto: "No photo. Add one so it can show.",
  notRead: "Too far down the catalogue for the home page to reach.",
};

/** The line shown under a featured lot's label for one issue. */
export function featuredIssueLine(issue: FeaturedLotIssue): string {
  return ISSUE_LINES[issue];
}

/** The sale-level sentence for the quiet Notice above the featured list, in one string. */
export function featuredSaleLineText(line: FeaturedSaleLine): string {
  switch (line.kind) {
    case "nothingFeatured":
      return "No lots featured. The home page picks this sale's lots itself: the top lots by bid for the cover and the wall, catalogue order for Bid now and Highlights, the highest estimates for its Coming up card.";
    case "oneCanHang":
      return "Only 1 featured lot can hang. The wall uses the top lots by bid until 2 or more can.";
    case "catalogueNotPublic":
      return "The catalogue is not public yet, so none of this sale's lots show on the home page.";
    case "lotsCannotShow":
      return line.count === 1
        ? "1 featured lot cannot show on the home page. It stays on your list; the page skips it."
        : `${line.count} featured lots cannot show on the home page. They stay on your list; the page skips them.`;
  }
}

/**
 * The same sentence split as the Cover tab's other Notices are: the first sentence is the title,
 * the rest (the same words) is the body.
 */
export function featuredSaleLineParts(line: FeaturedSaleLine): { title: string; detail?: string } {
  const text = featuredSaleLineText(line);
  const match = /^(.+?\.)\s+(.+)$/s.exec(text);
  return match?.[1] && match[2] ? { title: match[1], detail: match[2] } : { title: text };
}

/**
 * The catalogue is out once the sale is scheduled or live and public, the rule
 * `saleCatalogueIsOut` applies on the home page (the parity test pins the two together).
 */
function catalogueIsOut(sale: PublicCatalogSaleContext): boolean {
  return (sale.status === "scheduled" || sale.status === "active") && isPublicCatalogSale(sale);
}

/**
 * Whether the wall and the cover can draw the lot: `hangLotPhoto` returns a photograph exactly for
 * a lot with a public status and a first image. It is restated here, not imported, so the admin
 * Cover tab does not pull the wall's layout code into a chunk the public pages share (the parity
 * test pins it to `hangLotPhoto`).
 */
function canHang(lot: FeaturedLotFacts): boolean {
  return isPublicLotStatus(lot.status) && Boolean(lot.images[0]);
}

/**
 * A lot the public never sees on any surface. That is a withdrawn lot (`isWithdrawnLot`, which the
 * catalogue page still reads) plus a voided one (an invalidated result, off every surface).
 */
function isWithdrawnOrVoided(lot: Pick<Lot, "status">): boolean {
  return isWithdrawnLot(lot) || lot.status === "voided";
}

/**
 * What stops each featured lot from showing on the home page, and the one line to say about the
 * sale. Every check follows the predicate the sections use (`hangLotPhoto`, `isPublicCatalogLot`,
 * `saleCatalogueIsOut`), and the parity tests pin each one, so a warning cannot disagree with the page. A lot with no issue is
 * exactly one `isPreviewableLot` accepts. Nothing here changes the list: the public page skips
 * such lots on its own.
 *
 * Once a sale has ended or been cancelled its lots can no longer lead the home page, so only the
 * lots that left the sale are reported (and "nothing featured" still says so).
 */
export function featuredLotIssues(
  sale: PublicCatalogSaleContext,
  lots: readonly FeaturedLotFacts[],
  featuredLotIds: readonly string[],
  options: FeaturedLotIssueOptions = {},
): FeaturedLotReport {
  const byId = new Map(lots.map((lot) => [lot.id, lot]));
  const out = catalogueIsOut(sale);
  const sold = sale.status === "ended" || sale.status === "cancelled";

  const checks = featuredLotIds.map((lotId, index): FeaturedLotCheck => {
    const rank = index + 1;
    const lot = byId.get(lotId);
    if (!lot) return { lotId, rank, issues: ["notInSale"] };
    if (sold) return { lotId, rank, issues: [] };
    if (isWithdrawnOrVoided(lot)) return { lotId, rank, issues: ["withdrawn"] };

    const issues: FeaturedLotIssue[] = [];
    if (out && lot.status === "ended") issues.push("closed");
    if (!isPublicCatalogLot(lot, sale) || !out) {
      issues.push("notPublished");
    }
    if (!lot.images[0]) issues.push("noPhoto");
    if (options.unreadLotIds?.has(lotId)) issues.push("notRead");
    return { lotId, rank, issues };
  });

  return {
    lots: checks,
    saleLine: saleLine(byId, featuredLotIds, checks, out, sold),
  };
}

function saleLine(
  byId: ReadonlyMap<string, FeaturedLotFacts>,
  featuredLotIds: readonly string[],
  checks: readonly FeaturedLotCheck[],
  out: boolean,
  sold: boolean,
): FeaturedSaleLine | null {
  if (featuredLotIds.length === 0) return { kind: "nothingFeatured" };
  if (sold) return null;
  const hangable = featuredLotIds.filter((id) => {
    const lot = byId.get(id);
    return lot !== undefined && canHang(lot);
  });
  if (hangable.length === 1) return { kind: "oneCanHang" };
  if (!out) return { kind: "catalogueNotPublic" };
  const count = checks.filter((check) => check.issues.length > 0).length;
  return count > 0 ? { kind: "lotsCannotShow", count } : null;
}
