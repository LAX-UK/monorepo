import { MarketingSection } from "@/components/marketing/marketing-section";
import type { HomePressItem } from "@/lib/home-sections/types";
import { MARKETING_CARD_LIFT } from "@/lib/marketing/chrome";
import { CARD_LINK_CARD, CardLink } from "@auction/marketing-ui/card-link";
import { cn } from "@auction/ui/lib/utils";

/** The latest coverage of the house, each a ruled card that opens the article in a new tab. */
export function HomePressSection({ items }: { items: readonly HomePressItem[] }) {
  return (
    <MarketingSection
      id="home-press"
      heading="In the press"
      action={{ href: "/press", label: "Press" }}
    >
      <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-3 md:gap-6">
        {items.map((item) => (
          <li
            key={item.id}
            className={cn(
              "min-w-0 border-t border-lax-line-strong pt-4",
              CARD_LINK_CARD,
              MARKETING_CARD_LIFT,
            )}
          >
            <p className="m-0 font-body text-xs leading-4 text-on-surface-variant">{item.label}</p>
            <h3 className="m-0 mt-2 font-headline text-lg font-medium leading-[26px] text-on-surface">
              <CardLink href={item.href} target="_blank" rel="noopener noreferrer">
                {item.headline}
                <span className="sr-only"> (opens in a new tab)</span>
              </CardLink>
            </h3>
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
