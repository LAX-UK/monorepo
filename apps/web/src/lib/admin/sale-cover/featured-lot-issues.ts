import type { Lot } from "@auction/types";
import {
  type PublicCatalogSaleContext,
  isPublicCatalogLot,
  isPublicCatalogSale,
  isPublicLotStatus,
  isWithdrawnLot,
} from "@auction/validators";
import {
  type CoverHomeFacts,
  type FeaturedLotIssue,
  type FeaturedLotReport,
  type LotShowFacts,
  featuredLotReport,
} from "./featured-lot-report";

// This file runs on the server (the Cover page's loader) and in tests, never in the browser: see
// `featured-lot-report.ts`. It imports only from the shared packages, so it cannot change the
// chunks the public routes share.

/** The facts about a lot that the home sections' own predicates read. */
export type FeaturedLotFacts = Pick<Lot, "id" | "saleId" | "status" | "images">;

export type FeaturedLotIssueOptions = {
  /** Lots the home page does not read for this sale (the preview knows them; the Cover tab does not). */
  unreadLotIds?: ReadonlySet<string>;
};

/**
 * The catalogue is out once the sale is scheduled or live and public, the rule
 * `saleCatalogueIsOut` applies on the home page (the parity test pins the two together).
 */
export function catalogueIsOut(sale: PublicCatalogSaleContext): boolean {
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
 * What stops one lot from showing on the home page, in the order of the issue table. Every check
 * follows the predicate the sections use (`hangLotPhoto`, `isPublicCatalogLot`,
 * `saleCatalogueIsOut`), and the parity tests pin each one, so a warning cannot disagree with the
 * page. A lot with no issue is exactly one `isPreviewableLot` accepts.
 *
 * Once a sale has ended or been cancelled its lots can no longer lead the home page, so none is
 * reported.
 */
export function lotShowFacts(
  sale: PublicCatalogSaleContext,
  lot: FeaturedLotFacts,
  options: FeaturedLotIssueOptions = {},
): LotShowFacts {
  const hang = canHang(lot);
  if (sale.status === "ended" || sale.status === "cancelled") {
    return { issues: [], canHang: hang };
  }
  if (isWithdrawnOrVoided(lot)) return { issues: ["withdrawn"], canHang: hang };

  const out = catalogueIsOut(sale);
  const issues: FeaturedLotIssue[] = [];
  if (out && lot.status === "ended") issues.push("closed");
  if (!isPublicCatalogLot(lot, sale) || !out) issues.push("notPublished");
  if (!lot.images[0]) issues.push("noPhoto");
  if (options.unreadLotIds?.has(lot.id)) issues.push("notRead");
  return { issues, canHang: hang };
}

/** The facts the Cover tab needs for every lot of the sale. */
export function coverHomeFacts(
  sale: PublicCatalogSaleContext,
  lots: readonly FeaturedLotFacts[],
  options: FeaturedLotIssueOptions = {},
): CoverHomeFacts {
  return {
    catalogueOut: catalogueIsOut(sale),
    lots: Object.fromEntries(lots.map((lot) => [lot.id, lotShowFacts(sale, lot, options)])),
  };
}

/** Both halves in one call, for tests and the preview: the facts, then the report. */
export function featuredLotIssues(
  sale: PublicCatalogSaleContext,
  lots: readonly FeaturedLotFacts[],
  featuredLotIds: readonly string[],
  options: FeaturedLotIssueOptions = {},
): FeaturedLotReport {
  return featuredLotReport(sale.status, coverHomeFacts(sale, lots, options), featuredLotIds);
}
