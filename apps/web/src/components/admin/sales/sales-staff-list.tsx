"use client";

import { SaleSegments } from "@/components/admin/sales/sale-state-line";
import { type SaleActionTarget, useSaleActions } from "@/components/admin/sales/use-sale-actions";
import { StaffBulkOperations } from "@/components/admin/staff/staff-bulk-operations";
import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import { ExportButton } from "@/components/exports/export-button";
import { getSaleBulkOperations } from "@/lib/admin/bulk-ops/sales";
import { adminSaleDetailTabHref, adminSaleSetupHref } from "@/lib/admin/catalog-route-helpers";
import { listQueryOf } from "@/lib/admin/list-record";
import {
  SALES_DEFAULT_SORT,
  SALE_DELIVERY_FILTERS,
  type SalesListSearch,
  type SalesStaffRow,
  salesListHref,
  salesSortHref,
  salesSortState,
} from "@/lib/admin/sales/sales-staff-list.vm";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import {
  type AttentionStripItem,
  type DataColumn,
  DataViews,
  FilterSheet,
  ListPage,
  type Metric,
  PrimaryCell,
  StaffButton,
  type DataView as StaffDataView,
  StaffDate,
  StatusBadge,
  TableSearch,
  recordHrefInList,
  staffButtonVariants,
} from "@auction/staff-ui";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

export type SalesStaffListProps = {
  rows: SalesStaffRow[];
  search: SalesListSearch;
  views: StaffDataView[];
  activeLens: string;
  attention: AttentionStripItem[];
  metrics: Metric[];
  filterChips: Array<{ id: string; label: string; clearHref: string }>;
  pageSize: number;
  pagination: { summary: string; prevHref: string | null; nextHref: string | null } | null;
  canManageSales: boolean;
  exportFilters: Record<string, unknown>;
  listError: string | null;
  filtered: boolean;
};

/** Stacked rows line their text up with the title, past the thumbnail and its gap. */
const STACKED_TEXT = "block whitespace-normal pl-11 text-staff-muted";

/**
 * The sale's first cell. In a table row the line under the title carries the notes too. Stacked,
 * only the title is here and wraps: the line and the notes get their own full-width rows below.
 */
function saleCell(row: SalesStaffRow, href: string, stacked: boolean) {
  const line = stacked ? undefined : (
    <>
      <SaleSegments segments={row.line.facts} />
      {row.line.notes.length > 0 ? (
        <>
          <span aria-hidden>{" · "}</span>
          <SaleSegments segments={row.line.notes} />
        </>
      ) : null}
    </>
  );
  return (
    <PrimaryCell
      href={href}
      Link={Link}
      wrap={stacked}
      thumbnail={{ src: row.coverImageUrl, missingLabel: "No cover image yet" }}
      secondary={line}
    >
      {row.title}
    </PrimaryCell>
  );
}

export function saleActionTarget(row: SalesStaffRow): SaleActionTarget {
  return {
    id: row.id,
    title: row.title,
    status: row.statusCode,
    saleroom: row.saleroom,
    canDelete: row.canDelete,
    sellingOnAtg: row.sellingOnAtg === true,
  };
}

/**
 * Bid's sales on the staff list template: lifecycle views with counts, search, a delivery
 * filter, server sorting by start or newest, and bulk publish, cancel and delete for roles that
 * may. A row opens the sale's page, which keeps this list's query for Previous and Next; Back
 * returns to the list as it was. Every row's `…` menu holds the sale's actions, each confirmed
 * first.
 */
export function SalesStaffList(props: SalesStaffListProps) {
  const { rows, search } = props;
  const { pending, navigate, Link: ListLink } = useStaffListNavigation();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const listQuery = useMemo(() => listQueryOf(search, ["sale"]), [search]);
  const recordHref = useCallback(
    (row: SalesStaffRow) => recordHrefInList(row.href, listQuery),
    [listQuery],
  );
  const saleActions = useSaleActions({ canManageSales: props.canManageSales });
  const operations = useMemo(
    () => getSaleBulkOperations(props.canManageSales),
    [props.canManageSales],
  );
  const q = typeof search.q === "string" ? search.q : "";
  const delivery = typeof search.delivery === "string" ? search.delivery : "";

  const columns = useMemo<DataColumn<SalesStaffRow>[]>(
    () => [
      {
        id: "sale",
        header: "Sale",
        mobile: "hidden",
        cell: (row) => saleCell(row, recordHref(row), false),
      },
      {
        // The stacked row: the title and its line wrap instead of being cut, the notes sit below.
        id: "sale-stacked",
        header: "Sale",
        phoneOnly: true,
        mobile: "title",
        truncate: false,
        cell: (row) => saleCell(row, recordHref(row), true),
      },
      {
        id: "facts",
        header: "Facts",
        phoneOnly: true,
        mobile: "detail",
        cell: (row) => (
          <span className={STACKED_TEXT}>
            <SaleSegments segments={row.line.facts} />
          </span>
        ),
      },
      {
        id: "note",
        header: "State",
        phoneOnly: true,
        mobile: "detail",
        cell: (row) =>
          row.line.notes.length > 0 ? (
            // A note that starts its own line starts with a capital ("Close it on ATG").
            <span className={`${STACKED_TEXT} first-letter:uppercase`}>
              <SaleSegments segments={row.line.notes} />
            </span>
          ) : null,
      },
      {
        id: "status",
        header: "Status",
        width: "148px",
        mobile: "badge",
        truncate: false,
        cell: (row) => (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <StatusBadge
              tone={row.status.tone}
              live={row.status.live ?? false}
              {...(row.status.shape ? { shape: row.status.shape } : {})}
            >
              {row.status.label}
            </StatusBadge>
            {row.isTest ? <StatusBadge tone="neutral">Test</StatusBadge> : null}
          </span>
        ),
      },
      {
        id: "lots",
        header: "Lots",
        width: "88px",
        numeric: true,
        hideBelow: "lg",
        mobile: "hidden",
        cell: (row) => new Intl.NumberFormat("en-GB").format(row.lotCount),
      },
      {
        id: "starts",
        header: "Starts",
        width: "176px",
        sortable: true,
        defaultSortDirection: "asc",
        mobile: "hidden",
        truncate: false,
        cell: (row) => <StaffDate value={row.startsAt} withTime />,
      },
      {
        id: "ends",
        header: "Ends",
        width: "176px",
        hideBelow: "md",
        mobile: "hidden",
        truncate: false,
        cell: (row) => (
          <span className="flex flex-col">
            <StaffDate value={row.endsAt} withTime />
            {row.when.endsNote ? (
              <span className="text-staff-xs text-staff-muted">{row.when.endsNote}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: "when",
        header: "When",
        phoneOnly: true,
        mobile: "meta",
        truncate: false,
        cell: (row) => (
          <span className={STACKED_TEXT}>
            {row.when.phoneLabel} <StaffDate value={row.when.phoneAt} withTime />
          </span>
        ),
      },
      {
        id: "added",
        header: "Added",
        width: "120px",
        sortable: true,
        defaultSortDirection: "desc",
        hideBelow: "xl",
        mobile: "hidden",
        truncate: false,
        cell: (row) => <StaffDate value={row.addedAt} />,
      },
    ],
    [recordHref],
  );

  const activeFilters = props.filterChips.map((chip) => ({
    id: chip.id,
    label: chip.label,
    onRemove: () => navigate(chip.clearHref),
  }));

  return (
    <>
      <ListPage<SalesStaffRow>
        title="Sales"
        description="Auction sales. Plan and publish them, follow them live and close them out."
        Link={ListLink}
        listKey="bid-admin.sales"
        editRequires={SALES_ACCESS}
        primaryAction={
          props.canManageSales ? (
            <StaffButton asChild variant="primary" size="sm" icon={<Plus aria-hidden />}>
              <Link href="/admin/sales/new">New sale</Link>
            </StaffButton>
          ) : null
        }
        exportAction={
          <ExportButton
            entityType="sales"
            filters={props.exportFilters}
            className={staffButtonVariants({ variant: "secondary", size: "sm" })}
          />
        }
        attention={props.attention}
        metrics={{ label: "Sales summary", period: "All sales", items: props.metrics }}
        views={<DataViews views={props.views} activeId={props.activeLens} Link={ListLink} />}
        search={
          <TableSearch
            key={q}
            fullWidth
            label="Search sales"
            placeholder="Search by sale title"
            value={q}
            onSearch={(next) => navigate(salesListHref(search, { q: next || null }))}
          />
        }
        filters={
          <FilterSheet
            title="Filter sales"
            description="The time window is set by the tabs above the list."
            sections={[
              {
                kind: "radio",
                id: "delivery",
                label: "How it is sold",
                anyLabel: "Any",
                options: SALE_DELIVERY_FILTERS,
                value: delivery,
              },
            ]}
            onApply={(values) =>
              navigate(salesListHref(search, { delivery: (values.delivery as string) || null }))
            }
          />
        }
        activeFilters={activeFilters}
        onClearFilters={() => navigate(salesListHref(search, { q: null, delivery: null }))}
        loading={pending}
        filtered={props.filtered}
        error={
          props.listError
            ? { description: props.listError, onRetry: () => navigate(salesListHref(search, {})) }
            : null
        }
        empty={{
          title: "No sales yet",
          description: "Create a sale to group lots for a session or a season.",
          ...(props.canManageSales
            ? {
                action: (
                  <StaffButton asChild size="sm" variant="primary">
                    <Link href="/admin/sales/new">New sale</Link>
                  </StaffButton>
                ),
              }
            : {}),
        }}
        noResults={{ noun: "sales" }}
        table={{
          columns,
          data: rows,
          getRowId: (row) => row.id,
          defaultDensity: "comfortable",
          defaultHiddenColumns: ["added"],
          defaultSort: SALES_DEFAULT_SORT,
          sort: salesSortState(typeof search.sort === "string" ? search.sort : undefined),
          onSortChange: (sort) => navigate(salesSortHref(search, sort)),
          rowHref: recordHref,
          ...(props.canManageSales
            ? {
                selectedIds: selected,
                onSelectedIdsChange: setSelected,
                bulkNoun: { one: "sale", other: "sales" },
                bulkActions: (chosen: SalesStaffRow[]) => (
                  <StaffBulkOperations
                    operations={operations}
                    selectedIds={chosen.map((row) => row.id)}
                    onClear={() => setSelected(new Set())}
                    noun={{ one: "sale", other: "sales" }}
                  />
                ),
              }
            : {}),
          rowActions: {
            label: (row) => `Actions for sale ${row.title}`,
            actions: (row) => [
              { id: "page", label: "Open sale page", href: recordHref(row) },
              { id: "lots", label: "Open lots", href: adminSaleDetailTabHref(row.id, "lots") },
              ...(props.canManageSales && row.editHref
                ? [{ id: "edit", label: "Edit sale", href: row.editHref }]
                : []),
              ...(props.canManageSales && row.statusCode === "draft"
                ? [{ id: "setup", label: "Continue setup", href: adminSaleSetupHref(row.id) }]
                : []),
              {
                id: "site",
                label: "View on site",
                onSelect: () => window.open(row.publicHref, "_blank", "noopener,noreferrer"),
              },
              ...saleActions.actionsFor(saleActionTarget(row)),
            ],
          },
        }}
        pageSize={{
          value: props.pageSize,
          onChange: (size) => navigate(salesListHref(search, { limit: size })),
        }}
        pagination={props.pagination}
      />
      {saleActions.dialogs}
    </>
  );
}
