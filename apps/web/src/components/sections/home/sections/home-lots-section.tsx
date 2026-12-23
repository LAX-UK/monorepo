import { MarketingSection } from "@/components/marketing/marketing-section";
import { HomeLotGrid, type HomeLotWatch } from "@/components/sections/home/sections/home-lot-grid";
import type { HomeLotPool } from "@/lib/home-sections/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";

/**
 * Two columns and four cards below the desktop breakpoint, four columns and every card from it, so
 * no row is ever left with one or two cards on its own.
 */
const LOTS_GRID_CLASS = "md:grid-cols-2 lg:grid-cols-4 max-lg:[&>li:nth-child(n+5)]:hidden";
const LOTS_SIZES = "(max-width: 1023px) 50vw, 25vw";

/**
 * The lots section: lots drawn from several sales, as the one lot card with the sale named under
 * it. When there is a link to more lots it sits beside the heading on a desktop and under the cards below it.
 */
export function HomeLotsSection({
  id,
  rail,
  watch,
}: {
  id: string;
  rail: HomeLotPool;
  watch: HomeLotWatch;
}) {
  return (
    <MarketingSection
      id={id}
      heading={rail.heading}
      subtitle={rail.subtitle}
      {...(rail.seeAll ? { action: rail.seeAll } : {})}
      actionClassName="max-lg:hidden"
    >
      <HomeLotGrid
        lots={rail.lots}
        label={rail.heading}
        watch={watch}
        className={LOTS_GRID_CLASS}
        sizes={LOTS_SIZES}
        showSale={new Set(rail.lots.map((lot) => lot.saleTitle)).size > 1}
      />
      {rail.seeAll ? (
        <div className="mt-8 lg:hidden">
          <ButtonLink
            Link={Link}
            href={rail.seeAll.href}
            variant="secondary"
            size="lg"
            className="w-full"
          >
            {rail.seeAll.label}
          </ButtonLink>
        </div>
      ) : null}
    </MarketingSection>
  );
}
