import { MarketingSection } from "@/components/marketing/marketing-section";
import { HomeLiveSaleCard } from "@/components/sections/home/sections/home-live-sale-card";
import { cardRowColumns, cardRowCount } from "@/lib/home-sections/card-row";
import type { LiveNowVM } from "@/lib/home-sections/live-now";
import { cn } from "@auction/ui/lib/utils";

/**
 * "Live now" for two or more live sales: a card per sale, soonest close first, in the row Coming
 * up uses (two cards are two columns, three are three; a phone stacks them). Three cards hold at
 * two columns until 1024px so each strip tile stays at least 44px. With four or more live sales
 * the heading links to all of them. One live sale keeps the "In this sale" hang.
 */
export function HomeLiveNowSection({
  liveNow,
  signedIn,
  canParticipate,
}: {
  liveNow: LiveNowVM;
  signedIn: boolean;
  /** False for staff, whose cards carry no bidding actions. */
  canParticipate: boolean;
}) {
  const count = cardRowCount(liveNow.cards.length);
  return (
    <MarketingSection id="home-live-now" heading="Live now" action={liveNow.allLive ?? undefined}>
      <ul
        className={cn(
          "m-0 grid list-none gap-4 p-0 md:gap-6",
          cardRowColumns(liveNow.cards.length, "lg"),
        )}
      >
        {liveNow.cards.map((card) => (
          <li key={card.id} className="min-w-0">
            <HomeLiveSaleCard
              live={card}
              columns={count}
              signedIn={signedIn}
              canParticipate={canParticipate}
            />
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
