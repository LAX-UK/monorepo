import type { SaleResultTopLot, SaleResultsSummary } from "@auction/domain";

/** The top lots a summary lists; none before the sale's results are final. */
export function topLotsOf(summary: SaleResultsSummary | null | undefined): SaleResultTopLot[] {
  return summary?.state === "final" ? summary.topLots : [];
}

/** The same summary listing `topLots` instead (a no-op for a summary that is not final). */
export function withTopLots(
  summary: SaleResultsSummary | null,
  topLots: SaleResultTopLot[],
): SaleResultsSummary | null {
  return summary?.state === "final" ? { ...summary, topLots } : summary;
}
