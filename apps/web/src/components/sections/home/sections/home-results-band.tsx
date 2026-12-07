import { MarketingSection } from "@/components/marketing/marketing-section";
import { ResultsSaleRow } from "@/components/sections/results/results-sale-row";
import type { HomeResultsBand } from "@/lib/home-sections/types";

/**
 * The latest sales with results, one row each: figures, the top lots with their prices, and a
 * quiet link to the sale's results. Rows are the Results page's row with its price strip on.
 */
export function HomeResultsBandSection({ band }: { band: HomeResultsBand }) {
  return (
    <MarketingSection
      id="home-recent-results"
      heading="Recent results"
      subtitle={band.subtitle}
      action={band.seeAll}
    >
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {band.rows.map((row) => (
          <ResultsSaleRow key={row.id} row={row} strip={row.strip ?? { tiles: [] }} />
        ))}
      </ul>
    </MarketingSection>
  );
}
