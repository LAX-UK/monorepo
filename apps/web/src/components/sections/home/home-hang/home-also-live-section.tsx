import { MarketingSection } from "@/components/marketing/marketing-section";
import { HomeAlsoLiveRow } from "@/components/sections/home/sections/home-also-live-row";
import type { AlsoLiveVM } from "@/lib/home-sections/also-live";

/**
 * "Also live" for two or more live sales: a compact row for each live sale the cover does not
 * show, soonest close first. Two rows sit side by side from 768px and stack on a phone, so they
 * stand in for the tall cards without pushing the lots down. With more live sales than the rows
 * hold, the heading links to all of them. One live sale keeps the "In this sale" hang.
 */
export function HomeAlsoLiveSection({
  alsoLive,
  signedIn,
  canParticipate,
}: {
  alsoLive: AlsoLiveVM;
  signedIn: boolean;
  /** False for staff, whose rows carry no bidding actions. */
  canParticipate: boolean;
}) {
  return (
    <MarketingSection
      id="home-also-live"
      heading="Also live"
      action={alsoLive.allLive ?? undefined}
    >
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 md:gap-4">
        {alsoLive.rows.map((row) => (
          <li key={row.id} className="min-w-0">
            <HomeAlsoLiveRow row={row} signedIn={signedIn} canParticipate={canParticipate} />
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
