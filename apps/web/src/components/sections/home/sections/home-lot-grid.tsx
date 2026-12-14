import { HomeLot, type HomeLotWatch } from "@/components/sections/home/sections/home-lot";
import type { HomeLotCard } from "@/lib/home-sections/types";
import { MarketingWorkGrid } from "@auction/marketing-ui/marketing-work-card";

export type { HomeLotWatch };

/** Lots as the one lot card. The sections around it say which lots these are. */
export function HomeLotGrid({
  lots,
  label,
  watch,
  className,
  sizes,
  showSale = false,
}: {
  lots: readonly HomeLotCard[];
  label: string;
  watch: HomeLotWatch;
  /** Overrides the grid's columns for a section that sets its own. */
  className?: string;
  /** The pictures' `sizes`, for a grid whose columns differ from the rails'. */
  sizes?: string;
  /** Names each lot's sale under it. */
  showSale?: boolean;
}) {
  return (
    <MarketingWorkGrid aria-label={label} {...(className ? { className } : {})}>
      {lots.map((lot) => (
        <HomeLot
          key={lot.id}
          lot={lot}
          watch={watch}
          showSale={showSale}
          {...(sizes ? { sizes } : {})}
        />
      ))}
    </MarketingWorkGrid>
  );
}
