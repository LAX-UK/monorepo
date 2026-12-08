import { MarketingSection } from "@/components/marketing/marketing-section";
import { HomeSaleCard } from "@/components/sections/home/sections/home-sale-card";
import type { LiveNowVM } from "@/lib/hang/live-now";
import { cn } from "@auction/ui/lib/utils";

/**
 * "Live now" for two or more live sales: a card per sale, soonest close first, in the same row
 * as Coming up (two cards are two columns, three are three; a phone stacks them). With four or
 * more live sales the heading links to all of them. One live sale keeps the "In this sale" hang.
 */
export function HomeLiveNowSection({
  liveNow,
  signedIn,
}: {
  liveNow: LiveNowVM;
  signedIn: boolean;
}) {
  return (
    <MarketingSection id="home-live-now" heading="Live now" action={liveNow.allLive ?? undefined}>
      <ul
        className={cn(
          "m-0 grid list-none gap-4 p-0 md:gap-6",
          liveNow.cards.length === 2 ? "md:grid-cols-2" : "md:grid-cols-3",
        )}
      >
        {liveNow.cards.map((card) => (
          <li key={card.id} className="min-w-0">
            <HomeSaleCard live={card} signedIn={signedIn} />
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
