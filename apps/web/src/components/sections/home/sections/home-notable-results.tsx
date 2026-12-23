import { MarketingViewAllLink } from "@/components/marketing/marketing-view-all-link";
import type { HomeLotRail } from "@/lib/home-sections/types";
import { MarketingNotableResults } from "@auction/marketing-ui/marketing-notable-results";
import { HomeLot, type HomeLotWatch } from "./home-lot";

/** The grid is four across from a tablet up, so a picture is a quarter of the width there. */
const NOTABLE_LOT_SIZES = "(max-width: 768px) 50vw, 25vw";

/** The year's highest prices: the shared section, filled with the one lot card. */
export function HomeNotableResultsSection({
  rail,
  watch,
}: {
  rail: HomeLotRail;
  watch: HomeLotWatch;
}) {
  return (
    <MarketingNotableResults
      id="home-notable-results"
      heading={rail.heading}
      subtitle={rail.subtitle}
      action={
        <MarketingViewAllLink href={rail.seeAll.href}>{rail.seeAll.label}</MarketingViewAllLink>
      }
    >
      {rail.lots.map((lot) => (
        <HomeLot key={lot.id} lot={lot} watch={watch} sizes={NOTABLE_LOT_SIZES} />
      ))}
    </MarketingNotableResults>
  );
}
