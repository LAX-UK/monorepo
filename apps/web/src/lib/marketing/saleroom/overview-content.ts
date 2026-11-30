import type { SaleOverviewVM } from "@/lib/marketing/saleroom/view-models";

/**
 * What the overview of a sale run on ATG has to say: its description, tags and terms. The
 * starting, ending and premium facts are LAX's own and would disagree with LAX Auctions, so such
 * a sale has no facts card; with none of these there is no overview at all.
 */
export function atgOverviewHasContent(
  overview: Pick<SaleOverviewVM, "description" | "tags" | "terms">,
): boolean {
  return (
    Boolean(overview.description?.trim()) || overview.tags.length > 0 || Boolean(overview.terms)
  );
}
