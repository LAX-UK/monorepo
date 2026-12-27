"use client";

import { saleRowActions } from "@/components/admin/sales/sale-row-actions";
import { SaleSegments } from "@/components/admin/sales/sale-state-line";
import { type SaleActionTarget, useSaleActions } from "@/components/admin/sales/use-sale-actions";
import { useSaleAtgActions } from "@/components/admin/sales/use-sale-atg-actions";
import { StaffBulkOperations } from "@/components/admin/staff/staff-bulk-operations";
import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import { ExportButton } from "@/components/exports/export-button";
import { getSaleBulkOperations } from "@/lib/admin/bulk-ops/sales";
import type { SaleLensId, SaleSettlementFilter } from "@/lib/admin/catalog/sales-lenses";
import { listQueryOf } from "@/lib/admin/list-record";
import { parseDepartmentIds } from "@/lib/admin/sales/department-names";
import {
  SALES_LOAD_ERROR_FILTERS_KEPT,
  SALES_LOAD_ERROR_TITLE,
  SALE_DELIVERY_FILTERS,
  SALE_SETTLEMENT_FILTER_OPTIONS,
  type SalesListSearch,
  type SalesStaffRow,
  salesEmptyCopy,
  salesListHref,
  salesSortHref,
  salesSortState,
} from "@/lib/admin/sales/sales-staff-list.vm";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import {
  type AttentionStripItem,
  CellThumbnail,
  type DataColumn,
  DataViews,
  FilterSheet,
  ListPage,
  type MetricCellItem,
  PrimaryCell,
  StaffButton,
  type DataView as StaffDataView,
  StaffDate,
  StaffStatusBadge,
  StatusBadge,
  TableSearch,
  formatStaffNumber,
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
  activeLens: SaleLensId;
  attention: AttentionStripItem[];
  metrics: MetricCellItem[];
  filterChips: Array<{ id: string; label: string; clearHref: string }>;
  pageSize: number;
  pagination: { summary: string; prevHref: string | null; nextHref: string | null } | null;
  canManageSales: boolean;
  exportFilters: Record<string, unknown>;
  /** The sales could not be read; the detail is in the server log, not on screen. */
  loadFailed: boolean;
  filtered: boolean;
  /** The departments the Filter sheet offers: the top-level categories. */
  departmentOptions?: ReadonlyArray<{ value: string; label: string }>;
  /** The settlement filter in force (Ended tab, or All with a link that names it). */
  settlement?: SaleSettlementFilter | null;
  /** When the next sale starts, for the Live tab's empty state. */
  nextSaleStartsAt?: string | null;
};

const COVER_LABEL = "No cover image yet";

/** Phone lines under the title: wrapped text, in the muted colour. */
const STACKED_TEXT = "block whitespace-normal text-staff-muted";

/**
 * The sale's first cell. In a table row the line under the title carries the notes too. Stacked,
 * the cover sits in a column of its own and the title wraps beside it; the line and notes are
 * rows below the title.
 */
function saleCell(row: SalesStaffRow, href: string) {
  return (
    <PrimaryCell
      href={href}
      Link={Link}
      thumbnail={{ src: row.coverImageUrl, missingLabel: COVER_LABEL }}
      secondary={
        <>
          <SaleSegments segments={row.line.facts} />
          {row.line.notes.length > 0 ? (
            <>
              <span aria-hidden>{" · "}</span>
              <SaleSegments segments={row.line.notes} />
            </>
          ) : null}
        </>
      }
    >
      {row.title}
    </PrimaryCell>
  );
}

/**
 * A settlement choice as a URL patch. Settlement belongs to ended sales, so choosing one on the
 * All tab opens the Ended tab with it; clearing it keeps the tab. A retired Closed or Settled
 * link carries the settlement in its tab, so those params go too.
 */
function settlementPatch(value: string | null | undefined) {
  return value
    ? { settlement: value, lens: "ended", lifecycle: null, status: null }
    : { settlement: null };
}

export function saleActionTarget(row: SalesStaffRow): SaleActionTarget {
  return {
    id: row.id,
    title: row.title,
    status: row.statusCode,
    saleroom: row.saleroom,
    canDelete: row.canDelete,
    atgRefusal: row.atg?.refusal ?? null,
  };
}

/**
 * Bid's sales on the staff list template: lifecycle views with counts, search, a delivery
 * filter, server sorting by start, end or when added (each tab opens in its own order), and bulk
 * publish, cancel and delete for roles that may. A row opens the sale's page, which keeps this list's query for Previous and Next; Back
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
  const atgActions = useSaleAtgActions();
  const operations = useMemo(
    () =>
      getSaleBulkOperations(
        props.canManageSales,
        new Map(rows.map((row) => [row.id, saleActionTarget(row)])),
      ),
    [props.canManageSales, rows],
  );
  const emptyCopy = salesEmptyCopy(props.activeLens, props.nextSaleStartsAt);
  const q = typeof search.q === "string" ? search.q : "";
  const departmentChoices = props.departmentOptions ?? [];
  const departments = parseDepartmentIds(search.department) ?? [];
  const delivery = typeof search.delivery === "string" ? search.delivery : "";
  // Settlement is a state of ended sales, so only the tabs that hold them offer it.
  const offersSettlement = props.activeLens === "ended" || props.activeLens === "all";

  const columns = useMemo<DataColumn<SalesStaffRow>[]>(
    () => [
      {
        id: "sale",
        header: "Sale",
        mobile: "title",
        truncate: false,
        cell: (row) => saleCell(row, recordHref(row)),
        stacked: {
          lead: (row) => <CellThumbnail src={row.coverImageUrl} label={COVER_LABEL} />,
          cell: (row) => (
            <PrimaryCell href={recordHref(row)} Link={Link} wrap>
              {row.title}
            </PrimaryCell>
          ),
        },
      },
      {
        id: "facts",
        header: "Facts",
        phoneOnly: true,
        mobile: "detail",
        cell: (row) => (
          <span className={STACKED_TEXT}>
            {row.isTest ? <span>Test sale · </span> : null}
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
            <StaffStatusBadge status={row.status} />
            {/* On a phone the badge column is narrow, so a test sale says so on its facts line. */}
            {row.isTest ? (
              <StatusBadge tone="neutral" className="max-md:hidden">
                Test
              </StatusBadge>
            ) : null}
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
        cell: (row) => formatStaffNumber(row.lotCount),
      },
      {
        id: "starts",
        header: "Starts",
        width: "208px",
        sortable: true,
        defaultSortDirection: "asc",
        mobile: "hidden",
        truncate: false,
        cell: (row) => <StaffDate value={row.startsAt} withTime />,
      },
      {
        id: "ends",
        header: "Ends",
        width: "208px",
        sortable: true,
        defaultSortDirection: "asc",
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
            {row.when.phoneLabel}{" "}
            <StaffDate value={row.when.phoneAt} withTime className="whitespace-nowrap" />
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
        metrics={{ label: "Sales summary", period: "Now", items: props.metrics }}
        views={<DataViews views={props.views} activeId={props.activeLens} Link={ListLink} />}
        search={
          <TableSearch
            key={q}
            fullWidth
            label="Search sales"
            placeholder="Search title, department or ATG id"
            value={q}
            onSearch={(next) => navigate(salesListHref(search, { q: next || null }))}
          />
        }
        filters={
          <FilterSheet
            title="Filter sales"
            sections={[
              {
                kind: "radio",
                id: "delivery",
                label: "How it is sold",
                anyLabel: "Any",
                options: SALE_DELIVERY_FILTERS,
                value: delivery,
              },
              ...(departmentChoices.length > 0
                ? [
                    {
                      kind: "checklist" as const,
                      id: "department",
                      label: "Department",
                      options: departmentChoices,
                      value: departments,
                    },
                  ]
                : []),
              ...(offersSettlement
                ? [
                    {
                      kind: "radio" as const,
                      id: "settlement",
                      label: "Settlement of ended sales",
                      anyLabel: "Any",
                      options: SALE_SETTLEMENT_FILTER_OPTIONS,
                      value: props.settlement ?? "",
                    },
                  ]
                : []),
            ]}
            onApply={(values) =>
              navigate(
                salesListHref(search, {
                  delivery: (values.delivery as string) || null,
                  department: ((values.department as string[] | undefined) ?? []).join(",") || null,
                  ...(offersSettlement ? settlementPatch(values.settlement as string) : {}),
                }),
              )
            }
          />
        }
        activeFilters={activeFilters}
        onClearFilters={() =>
          navigate(
            salesListHref(search, {
              q: null,
              delivery: null,
              department: null,
              needsSetup: null,
              ...settlementPatch(null),
            }),
          )
        }
        loading={pending}
        filtered={props.filtered}
        error={
          props.loadFailed
            ? {
                title: SALES_LOAD_ERROR_TITLE,
                description: props.filtered ? SALES_LOAD_ERROR_FILTERS_KEPT : null,
                onRetry: () => navigate(salesListHref(search, {})),
              }
            : null
        }
        empty={{
          title: emptyCopy.title,
          ...(emptyCopy.description || emptyCopy.nextStartsAt
            ? {
                description: emptyCopy.nextStartsAt ? (
                  <>
                    The next sale starts <StaffDate value={emptyCopy.nextStartsAt} withTime />.
                  </>
                ) : (
                  emptyCopy.description
                ),
              }
            : {}),
          ...(props.canManageSales && emptyCopy.offersNewSale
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
          // Added is the sort column of the Drafts tab, so only that tab shows it by default.
          defaultHiddenColumns: props.activeLens === "drafts" ? [] : ["added"],
          defaultSort: salesSortState(undefined, props.activeLens),
          sort: salesSortState(
            typeof search.sort === "string" ? search.sort : undefined,
            props.activeLens,
          ),
          onSortChange: (sort) => navigate(salesSortHref(search, sort, props.activeLens)),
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
            actions: (row) =>
              saleRowActions({
                row,
                canManageSales: props.canManageSales,
                atgActions: row.atg
                  ? atgActions.actionsFor({ id: row.id, title: row.title, atg: row.atg })
                  : [],
                lifecycleActions: saleActions.actionsFor(saleActionTarget(row)),
              }),
          },
        }}
        pageSize={{
          value: props.pageSize,
          onChange: (size) => navigate(salesListHref(search, { limit: size })),
        }}
        pagination={props.pagination}
      />
      {saleActions.dialogs}
      {atgActions.dialogs}
    </>
  );
}
