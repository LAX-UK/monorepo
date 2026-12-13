import { ViewItemListTracker } from "@/components/analytics/view-item-list-tracker";
import { DepartmentWorkCard } from "@/components/marketing/department/department-work-card";
import { MarketingSection } from "@/components/marketing/marketing-section";
import type { DepartmentDisplayStyle } from "@auction/domain";
import type { Lot } from "@auction/types";
import { ScrollRow } from "@auction/ui/components/scroll-row";

type Props = {
  id: string;
  heading: string;
  subtitle?: string;
  /** Where "All results" or "View all" leads, and what it is about for a screen reader. */
  action: { href: string; label: string; srSuffix: string };
  works: readonly Lot[];
  /** How each work is shown: its department's style. */
  styleOf: (lot: Lot) => DepartmentDisplayStyle;
  /** Names the list in analytics and to a screen reader. */
  listId: string;
  listName: string;
  compact?: boolean;
};

/**
 * One row of works on a selling page: four across from a laptop, a swipe row of cards on a phone
 * and a tablet. The caller decides whether there is a row at all; this draws what it is given.
 */
export function SellLotRow({
  id,
  heading,
  subtitle,
  action,
  works,
  styleOf,
  listId,
  listName,
  compact = false,
}: Props) {
  if (works.length === 0) return null;
  return (
    <MarketingSection
      id={id}
      heading={heading}
      subtitle={subtitle}
      action={action}
      size={compact ? "compact" : "page"}
    >
      <ViewItemListTracker listId={listId} listName={listName} itemIds={works.map((w) => w.id)} />
      <ScrollRow className="-mx-4 px-4 lg:mx-0 lg:px-0">
        <ul
          aria-label={heading}
          className="flex w-max gap-4 lg:grid lg:w-full lg:grid-cols-4 lg:gap-6"
        >
          {works.map((lot) => (
            <li key={lot.id} className="w-[calc((100vw-3rem)/2)] min-w-0 md:w-56 lg:w-auto">
              <DepartmentWorkCard lot={lot} displayStyle={styleOf(lot)} />
            </li>
          ))}
        </ul>
      </ScrollRow>
    </MarketingSection>
  );
}
