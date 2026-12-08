import { MarketingSection } from "@/components/marketing/marketing-section";
import type { HomeComingUp } from "@/lib/home-sections/types";
import { HomeComingUpRowItem } from "./home-coming-up-row";

/**
 * The sales still to come as a calendar: one row each, soonest first, with its date, how it is
 * held, a few of its lots on a desktop, and Remind me. The full dated list is the Auction calendar.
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
      <ul className="m-0 list-none border-t border-border-hairline p-0">
        {comingUp.rows.map((row) => (
          <li key={row.id} className="border-b border-border-hairline">
            <HomeComingUpRowItem row={row} signedIn={signedIn} />
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
