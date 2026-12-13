import { ViewItemListTracker } from "@/components/analytics/view-item-list-tracker";
import { DepartmentWorkCard } from "@/components/marketing/department/department-work-card";
import { MarketingSection } from "@/components/marketing/marketing-section";
import { DEPARTMENT_ROW_LIMIT } from "@/lib/departments/department-evidence";
import type { DepartmentDisplayStyle } from "@auction/domain";
import { MARKETING_WORK_GRID_CLASS } from "@auction/marketing-ui/marketing-work-card";
import type { Lot } from "@auction/types";

type Props = {
  works: readonly Lot[];
  categoryId: string;
  /** "Watches & clocks". */
  department: string;
  displayStyle: DepartmentDisplayStyle;
  /** Where every sold work in the department is listed. */
  allHref: string;
};

/**
 * One row of four works the department sold, each with the price it reached. `works` are sold
 * lots with pictures; the row is left out below four, so a thin department never shows a gap.
 */
export function DepartmentRecentlySold({
  works,
  categoryId,
  department,
  displayStyle,
  allHref,
}: Props) {
  if (works.length < DEPARTMENT_ROW_LIMIT) return null;
  const shown = works.slice(0, DEPARTMENT_ROW_LIMIT);
  return (
    <MarketingSection
      size="compact"
      id="department-sold"
      heading="Recently sold"
      subtitle="Prices include the buyer’s premium."
      action={{ href: allHref, label: "View all", srSuffix: `sold in ${department}` }}
    >
      <ViewItemListTracker
        listId={`department:${categoryId}:sold`}
        listName={`${department}: recently sold`}
        itemIds={shown.map((lot) => lot.id)}
      />
      {/* A plain grid, not `MarketingWorkGrid`: its scroll reveal keeps a row at opacity 0 until it
          is scrolled to, which left the heading over an empty band in a full-page capture. */}
      <ul className={MARKETING_WORK_GRID_CLASS} aria-label={`Recently sold in ${department}`}>
        {shown.map((lot) => (
          <li key={lot.id} className="min-w-0">
            <DepartmentWorkCard lot={lot} displayStyle={displayStyle} />
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
