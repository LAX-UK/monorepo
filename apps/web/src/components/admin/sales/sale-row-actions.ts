import { adminSaleDetailTabHref, adminSaleSetupHref } from "@/lib/admin/catalog-route-helpers";
import type { SalesStaffRow } from "@/lib/admin/sales/sales-staff-list.vm";
import type { OverflowAction } from "@auction/staff-ui";

type RowActionSources = {
  row: SalesStaffRow;
  canManageSales: boolean;
  /** The ATG actions of this row, already limited to what the sale's state offers. */
  atgActions: readonly OverflowAction[];
  /** Publish, revert, end, cancel and delete, from the sale's own actions. */
  lifecycleActions: readonly OverflowAction[];
};

const openSite = (href: string) => window.open(href, "_blank", "noopener,noreferrer");

/** The groups in order, a separator before each one after the first; an empty group is skipped. */
function grouped(...groups: readonly (readonly OverflowAction[])[]): OverflowAction[] {
  return groups
    .filter((group) => group.length > 0)
    .flatMap((group, groupIndex) =>
      group.map((action, index) =>
        groupIndex > 0 && index === 0 ? { ...action, separatorBefore: true } : action,
      ),
    );
}

/**
 * One row's `…` menu on the Sales list, in three groups: where to go (the sale's lots, its public
 * page and, for a sale ATG owns, the ATG actions), the work on the sale (edit, continue setup) and
 * its lifecycle (publish, cancel, delete). The row itself is the link to the sale's page, so the
 * menu does not repeat it. A sale ATG owns has no setup here: it is published on lax bid from ATG.
 */
export function saleRowActions({
  row,
  canManageSales,
  atgActions,
  lifecycleActions,
}: RowActionSources): OverflowAction[] {
  const goTo: OverflowAction[] = [
    { id: "lots", label: "Open lots", href: adminSaleDetailTabHref(row.id, "lots") },
    { id: "site", label: "View on lax bid", onSelect: () => openSite(row.publicHref) },
    ...(row.atg ? atgActions : []),
  ];
  const work: OverflowAction[] = [
    ...(canManageSales && row.editHref
      ? [{ id: "edit", label: "Edit sale", href: row.editHref }]
      : []),
    ...(canManageSales && !row.atg && row.statusCode === "draft"
      ? [{ id: "setup", label: "Continue setup", href: adminSaleSetupHref(row.id) }]
      : []),
  ];
  return grouped(goTo, work, lifecycleActions);
}
