import { MarketingSection } from "@/components/marketing/marketing-section";
import type { HomeComingUp } from "@/lib/home-sections/types";
import { HomeComingUpRowItem } from "./home-coming-up-row";

/**
 * The sales still to come, soonest first, as compact sale rows: two per line from 768px, stacked
 * on a phone (the same layout as "Also live"). The full dated list is the Auction calendar.
 */
export function HomeComingUpSection({
  comingUp,
  signedIn = false,
}: {
  comingUp: HomeComingUp;
  signedIn?: boolean;
}) {
  return (
    <MarketingSection id="home-coming-up" heading="Coming up" action={comingUp.seeAll}>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 md:gap-4">
        {comingUp.rows.map((row) => (
          <li key={row.id} className="min-w-0">
            <HomeComingUpRowItem row={row} signedIn={signedIn} />
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
