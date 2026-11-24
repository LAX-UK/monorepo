import { HomeLot, type HomeLotWatch } from "@/components/sections/home/sections/home-lot";
import type { HomeLotCard } from "@/lib/home-sections/types";
import { MarketingWorkGrid } from "@auction/marketing-ui/marketing-work-card";

export type { HomeLotWatch };

/** Lots as the one lot card. The sections around it say which lots these are. */
export function HomeLotGrid({
  lots,
  label,
  watch,
}: {
  lots: readonly HomeLotCard[];
  label: string;
  watch: HomeLotWatch;
}) {
  return (
    <MarketingWorkGrid aria-label={label}>
      {lots.map((lot) => (
        <HomeLot key={lot.id} lot={lot} watch={watch} />
      ))}
    </MarketingWorkGrid>
  );
}
