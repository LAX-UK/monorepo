import { adminSaleDetailTabHref, adminSaleSetupHref } from "@/lib/admin/catalog-route-helpers";
import type { SalesStaffRow } from "@/lib/admin/sales/sales-staff-list.vm";
import type { OverflowAction } from "@auction/staff-ui";

type RowActionSources = {
  row: SalesStaffRow;
  /** The sale's page, keeping the list's query for Previous and Next. */
  recordHref: string;
  canManageSales: boolean;
  /** The ATG actions of this row, already limited to what the sale's state offers. */
  atgActions: readonly OverflowAction[];
  /** Publish, revert, end, cancel and delete, from the sale's own actions. */
  lifecycleActions: readonly OverflowAction[];
};

const openSite = (href: string) => window.open(href, "_blank", "noopener,noreferrer");

/**
 * One row's `…` menu on the Sales list. A sale ATG owns is shaped by who can act on it: the row is
 * the link to its page, setup leads to publishing on lax.bid so it is not offered, its public
 * site is named for what it is, and the ATG actions follow. Every other sale keeps the menu it
 * has always had.
 */
export function saleRowActions({
  row,
  recordHref,
  canManageSales,
  atgActions,
  lifecycleActions,
}: RowActionSources): OverflowAction[] {
  const lots: OverflowAction = {
    id: "lots",
    label: "Open lots",
    href: adminSaleDetailTabHref(row.id, "lots"),
  };
  const edit: OverflowAction[] =
    canManageSales && row.editHref
      ? [{ id: "edit", label: "Edit sale", href: row.editHref, separatorBefore: Boolean(row.atg) }]
      : [];
  if (row.atg) {
    return [
      lots,
      {
        id: "site",
        label: "View on lax.bid",
        onSelect: () => openSite(row.publicHref),
      },
      ...atgActions,
      ...edit,
      ...lifecycleActions,
    ];
  }
  return [
    { id: "page", label: "Open sale page", href: recordHref },
    lots,
    ...edit,
    ...(canManageSales && row.statusCode === "draft"
      ? [{ id: "setup", label: "Continue setup", href: adminSaleSetupHref(row.id) }]
      : []),
    { id: "site", label: "View on site", onSelect: () => openSite(row.publicHref) },
    ...lifecycleActions,
  ];
}
