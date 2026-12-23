import type { SaleStatus } from "@auction/types";

// The Cover tab runs this file in the browser, so it imports no runtime code at all. The checks
// that need the catalogue's visibility rules (`featured-lot-issues.ts`) run on the server and
// arrive here as plain facts. Importing those rules into the browser bundle would add exports to
// the shared validators chunk that the public routes also load.

/** Why a featured lot cannot show on the home page now. */
export type FeaturedLotIssue =
  | "notInSale"
  | "withdrawn"
  | "closed"
  | "notPublished"
  | "noPhoto"
  | "notRead";

/** What the home sections' own predicates say about one lot of the sale. */
export type LotShowFacts = {
  /** In the order of {@link FEATURED_LOT_ISSUE_ORDER}; empty when the lot can show. */
  issues: FeaturedLotIssue[];
  /** Whether the wall and the cover can draw the lot (`hangLotPhoto` returns a photograph). */
  canHang: boolean;
};

/** Everything the Cover tab needs from the visibility rules, worked out on the server. */
export type CoverHomeFacts = {
  /** Whether the sale's catalogue is out, the rule `saleCatalogueIsOut` applies. */
  catalogueOut: boolean;
  /** By lot id, for every lot in the sale. */
  lots: Readonly<Record<string, LotShowFacts>>;
};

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
      return "No lots featured. The home page picks this sale's lots itself: the top lots by bid for the cover and the wall, catalogue order for Bid now and Highlights, the highest opening bid for its Coming up picture.";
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

/** Whether a sale is over: ended or cancelled, so its lots no longer lead the home page. */
function saleIsOver(status: SaleStatus): boolean {
  return status === "ended" || status === "cancelled";
}

/**
 * The checks for each featured lot and the one line to say about the sale. Nothing here changes
 * the list: the public page skips such lots on its own.
 *
 * Once a sale has ended or been cancelled only the lots that left the sale are reported (and
 * "nothing featured" still says so).
 */
export function featuredLotReport(
  saleStatus: SaleStatus,
  facts: CoverHomeFacts,
  featuredLotIds: readonly string[],
): FeaturedLotReport {
  const checks = featuredLotIds.map((lotId, index): FeaturedLotCheck => {
    const lot = facts.lots[lotId];
    return { lotId, rank: index + 1, issues: lot ? lot.issues : ["notInSale"] };
  });
  return { lots: checks, saleLine: saleLine(saleStatus, facts, featuredLotIds, checks) };
}

function saleLine(
  saleStatus: SaleStatus,
  facts: CoverHomeFacts,
  featuredLotIds: readonly string[],
  checks: readonly FeaturedLotCheck[],
): FeaturedSaleLine | null {
  if (featuredLotIds.length === 0) return { kind: "nothingFeatured" };
  if (saleIsOver(saleStatus)) return null;
  const hangable = featuredLotIds.filter((id) => facts.lots[id]?.canHang).length;
  if (hangable === 1) return { kind: "oneCanHang" };
  if (!facts.catalogueOut) return { kind: "catalogueNotPublic" };
  // A lot that left the sale is left out: its own row says to remove it, so the sentence here
  // does not also say it stays on the list.
  const count = checks.filter((check) =>
    check.issues.some((issue) => issue !== "notInSale"),
  ).length;
  return count > 0 ? { kind: "lotsCannotShow", count } : null;
}
