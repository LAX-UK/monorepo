"use client";

import {
  type FeatureOnHomeTarget,
  FeaturedOnHomeBadge,
  useFeatureOnHome,
} from "@/components/admin/lots/use-feature-on-home";
import { type LotActionTarget, useLotActions } from "@/components/admin/lots/use-lot-actions";
import { SaleSegments } from "@/components/admin/sales/sale-state-line";
import { StaffBulkOperations } from "@/components/admin/staff/staff-bulk-operations";
import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import { ExportButton } from "@/components/exports/export-button";
import { getLotBulkOperations } from "@/lib/admin/bulk-ops/lots";
import { listQueryOf } from "@/lib/admin/list-record";
import {
  LOTS_DEFAULT_SORT,
  LOT_STATUS_FILTERS,
  type LotsListSearch,
  type LotsStaffRow,
  lotsListHref,
  lotsSortHref,
  lotsSortState,
  lotsTeamViews,
} from "@/lib/admin/lots/lots-staff-list.vm";
import type { SaleSegment } from "@/lib/admin/sales/sale-state-line";
import { createSavedViewsPort } from "@/lib/admin/saved-views-port";
import {
  type AttentionStripItem,
  CellLink,
  CellThumbnail,
  type DataColumn,
  DataViews,
  type EntityOption,
  FilterSheet,
  ListPage,
  type Metric,
  PrimaryCell,
  StaffButton,
  type DataView as StaffDataView,
  StaffDate,
  StaffStatusBadge,
  TableSearch,
  recordHrefInList,
  staffButtonVariants,
  useSavedViews,
} from "@auction/staff-ui";
import { Clock, FilePen, Gavel, Radio } from "@auction/staff-ui/icons";
import { Plus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useMemo, useState } from "react";

const NO_PHOTOS_LABEL = "No photos yet";

/** Phone lines under the title: wrapped text, in the muted colour. */
const STACKED_TEXT = "block whitespace-normal text-staff-muted";

const LOT_METRIC_ICONS: Record<string, ReactNode> = {
  live: <Radio />,
  ending: <Clock />,
  draft: <FilePen />,
  hammer: <Gavel />,
};

export type LotsStaffListProps = {
  rows: LotsStaffRow[];
  search: LotsListSearch;
  views: StaffDataView[];
  activeLens: string;
  attention: AttentionStripItem[];
  metrics: Metric[];
  /** What the metrics cover: "All lots · hammer trend over the last 30 days". */
  metricsPeriod: string;
  filterChips: Array<{ id: string; label: string; clearHref: string }>;
  filterOptions: {
    sales: EntityOption[];
    artists: EntityOption[];
    categories: EntityOption[];
  };
  pageSize: number;
  pagination: { summary: string; prevHref: string | null; nextHref: string | null } | null;
  canManageCatalog: boolean;
  canManageAuction: boolean;
  canDecideWithdrawals: boolean;
  exportFilters: Record<string, unknown>;
  listError: string | null;
  filtered: boolean;
};

/** The row as the lot actions see it. */
export function lotActionTarget(row: LotsStaffRow): LotActionTarget {
  return {
    id: row.id,
    title: row.title,
    status: row.statusCode,
    inDraftSale: row.inDraftSale,
    canDelete: row.canDelete,
    hasWinner: row.hasWinner,
    withdrawalRequested: row.withdrawalRequestedAt !== null,
    onAtg: row.onAtg === true,
  };
}

/** The row as "Feature on home" sees it. */
export function featureOnHomeTarget(row: LotsStaffRow): FeatureOnHomeTarget {
  return {
    lotId: row.id,
    lotNumber: row.lotNumber,
    title: row.title,
    photos: row.photos,
    sale:
      row.saleId && row.saleTitle && row.saleStatus
        ? { id: row.saleId, title: row.saleTitle, status: row.saleStatus }
        : null,
    featuredRank: row.featuredRank,
    saleFeaturedCount: row.saleFeaturedCount,
  };
}

/**
 * Bid's lots on the staff list template: lenses (and the seller withdrawal requests) as views
 * with counts, saved and team views, search, a filter sheet for status, sale, artist and
 * category, server sorting, and bulk publish, withdraw and delete for roles that may. A row opens
 * the lot's page, which keeps this list's query for Previous and Next; Back returns to the list as
 * it was. Every row's `…` menu holds the lot's actions, each confirmed first.
 */
export function LotsStaffList(props: LotsStaffListProps) {
  const { rows, search, filtered } = props;
  const { pending, navigate, Link: ListLink } = useStaffListNavigation();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const listQuery = useMemo(() => listQueryOf(search, ["lot"]), [search]);
  const recordHref = useCallback(
    (row: LotsStaffRow) => recordHrefInList(row.href, listQuery),
    [listQuery],
  );
  const lotActions = useLotActions({
    canManageCatalog: props.canManageCatalog,
    canManageAuction: props.canManageAuction,
    canDecideWithdrawals: props.canDecideWithdrawals,
  });
  const { itemFor, badgeFor } = useFeatureOnHome({ canManage: props.canManageAuction });
  const featureItem = (row: LotsStaffRow) => {
    const item = itemFor(featureOnHomeTarget(row));
    return item ? [item] : [];
  };
  const port = useMemo(() => createSavedViewsPort("bid-admin.lots"), []);
  const saved = useSavedViews("bid-admin.lots", port, { legacyStorageKey: "staff.views.bid-lots" });
  const teamViews = useMemo(() => lotsTeamViews(), []);
  const currentQuery = lotsListHref(search, {}).split("?")[1] ?? "";
  const q = typeof search.q === "string" ? search.q : "";
  const status = typeof search.status === "string" ? search.status : "";
  const saleId = typeof search.saleId === "string" ? search.saleId : "";
  const artistId = typeof search.artistId === "string" ? search.artistId : "";
  const categoryId = typeof search.categoryId === "string" ? search.categoryId : "";
  const operations = useMemo(
    () => (props.canManageCatalog ? getLotBulkOperations(props.canManageAuction) : []),
    [props.canManageCatalog, props.canManageAuction],
  );

  const columns = useMemo<DataColumn<LotsStaffRow>[]>(
    () => [
      {
        id: "lot",
        header: "Lot",
        mobile: "title",
        truncate: false,
        cell: (row) => (
          <PrimaryCell
            href={recordHref(row)}
            Link={Link}
            thumbnail={{ src: row.thumbnailUrl, missingLabel: NO_PHOTOS_LABEL }}
            secondary={row.line.length > 0 ? <SaleSegments segments={row.line} /> : null}
          >
            {row.title}
          </PrimaryCell>
        ),
        // On a phone the picture sits beside the title, and the line under it wraps whole.
        stacked: {
          lead: (row) => <CellThumbnail src={row.thumbnailUrl} label={NO_PHOTOS_LABEL} />,
          cell: (row) => (
            <PrimaryCell href={recordHref(row)} Link={Link} wrap>
              {row.title}
            </PrimaryCell>
          ),
        },
      },
      {
        id: "line",
        header: "Lot",
        phoneOnly: true,
        mobile: "detail",
        cell: (row) => {
          // On a phone a row carries one badge, so "Featured #2" joins this line.
          const featured = badgeFor(featureOnHomeTarget(row));
          const segments: SaleSegment[] = [
            ...row.line,
            ...(featured ? [{ text: featured, tone: "muted" as const }] : []),
          ];
          return segments.length > 0 ? (
            <span className={STACKED_TEXT}>
              <SaleSegments segments={segments} />
            </span>
          ) : null;
        },
      },
      {
        id: "status",
        header: "Status",
        width: "220px",
        mobile: "badge",
        truncate: false,
        cell: (row) => {
          const featured = badgeFor(featureOnHomeTarget(row));
          return (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <StaffStatusBadge status={row.status} />
              {featured ? <FeaturedOnHomeBadge text={featured} className="max-md:hidden" /> : null}
            </span>
          );
        },
      },
      {
        id: "sale",
        header: "Sale",
        width: "17%",
        hideBelow: "lg",
        mobile: "meta",
        cell: (row) =>
          row.saleHref && row.saleTitle ? (
            <CellLink href={row.saleHref} Link={Link}>
              {row.saleTitle}
            </CellLink>
          ) : null,
      },
      {
        id: "estimate",
        header: "Estimate",
        width: "148px",
        numeric: true,
        hideBelow: "xl",
        mobile: "hidden",
        cell: (row) => row.estimate,
      },
      {
        id: "hammer",
        header: "Hammer",
        width: "112px",
        numeric: true,
        sortable: true,
        defaultSortDirection: "desc",
        mobile: "meta",
        cell: (row) => row.hammer,
      },
      {
        id: "ends",
        header: "Ends",
        width: "172px",
        sortable: true,
        defaultSortDirection: "asc",
        hideBelow: "md",
        mobile: "meta",
        truncate: false,
        cell: (row) => <StaffDate value={row.endsAt} withTime />,
      },
      {
        id: "added",
        header: "Added",
        width: "120px",
        sortable: true,
        defaultSortDirection: "desc",
        hideBelow: "lg",
        mobile: "hidden",
        truncate: false,
        cell: (row) => <StaffDate value={row.addedAt} />,
      },
    ],
    [recordHref, badgeFor],
  );

  const activeFilters = props.filterChips.map((chip) => ({
    id: chip.id,
    label: chip.label,
    onRemove: () => navigate(chip.clearHref),
  }));
  const clearHref = lotsListHref(search, {
    q: null,
    status: null,
    saleId: null,
    artistId: null,
    categoryId: null,
    sort: null,
  });
  const access = props.canManageCatalog || props.canManageAuction ? "full" : "read-only";

  return (
    <>
      <ListPage<LotsStaffRow>
        title="Lots"
        description="Catalogue lots. Publish, schedule and withdraw them, and decide sellers' withdrawal requests."
        Link={ListLink}
        listKey="bid-admin.lots"
        access={access}
        primaryAction={
          props.canManageCatalog ? (
            <StaffButton asChild variant="primary" size="sm" icon={<Plus aria-hidden />}>
              <Link href="/admin/lots/new">New lot</Link>
            </StaffButton>
          ) : null
        }
        exportAction={
          <ExportButton
            entityType="lots"
            filters={props.exportFilters}
            className={staffButtonVariants({ variant: "secondary", size: "sm" })}
          />
        }
        attention={props.attention}
        metrics={{
          label: "Lots summary",
          period: props.metricsPeriod,
          items: props.metrics.map((metric) => ({ ...metric, icon: LOT_METRIC_ICONS[metric.id] })),
        }}
        views={
          <DataViews
            views={props.views}
            activeId={props.activeLens}
            Link={ListLink}
            team={teamViews}
            saved={saved}
            savedHref={(view) => `/admin/lots?${view.query}`}
            currentQuery={currentQuery}
          />
        }
        search={
          <TableSearch
            key={q}
            fullWidth
            label="Search lots"
            placeholder="Search by title, lot number or artist"
            value={q}
            onSearch={(next) => navigate(lotsListHref(search, { q: next || null }))}
          />
        }
        filters={
          <FilterSheet
            title="Filter lots"
            sections={[
              {
                kind: "radio",
                id: "status",
                label: "Status",
                anyLabel: "Any status",
                options: LOT_STATUS_FILTERS,
                value: status,
              },
              {
                kind: "entity",
                id: "saleId",
                label: "Sale",
                value: saleId,
                options: props.filterOptions.sales,
                placeholder: "Any sale",
                searchPlaceholder: "Search sales",
                emptyText: "No sales match.",
              },
              {
                kind: "entity",
                id: "artistId",
                label: "Artist",
                value: artistId,
                options: props.filterOptions.artists,
                placeholder: "Any artist",
                searchPlaceholder: "Search artists",
                emptyText: "No artists match.",
              },
              {
                kind: "entity",
                id: "categoryId",
                label: "Category",
                value: categoryId,
                options: props.filterOptions.categories,
                placeholder: "Any category",
                searchPlaceholder: "Search categories",
                emptyText: "No categories match.",
              },
            ]}
            onApply={(values) => {
              const nextStatus = (values.status as string) || null;
              navigate(
                lotsListHref(search, {
                  status: nextStatus,
                  // A status chosen here replaces the view tab's own status.
                  ...(nextStatus !== (status || null) ? { lens: null, needsPhotos: null } : {}),
                  saleId: (values.saleId as string) || null,
                  artistId: (values.artistId as string) || null,
                  categoryId: (values.categoryId as string) || null,
                }),
              );
            }}
          />
        }
        activeFilters={activeFilters}
        onClearFilters={() => navigate(clearHref)}
        loading={pending}
        filtered={filtered}
        error={
          props.listError
            ? { description: props.listError, onRetry: () => navigate(lotsListHref(search, {})) }
            : null
        }
        empty={{
          title: props.activeLens === "withdrawals" ? "No withdrawal requests" : "No lots yet",
          description:
            props.activeLens === "withdrawals"
              ? "When a seller asks to withdraw a lot, the lot appears here for a decision."
              : "Create the first draft lot, then add its photos and assign a seller.",
          ...(props.canManageCatalog && props.activeLens !== "withdrawals"
            ? {
                action: (
                  <StaffButton asChild size="sm" variant="primary">
                    <Link href="/admin/lots/new">New lot</Link>
                  </StaffButton>
                ),
              }
            : {}),
        }}
        noResults={{ noun: "lots" }}
        table={{
          columns,
          data: rows,
          getRowId: (row) => row.id,
          // The lot cell has a photo and a second line, which need 44px rows.
          defaultDensity: "comfortable",
          defaultHiddenColumns: ["added"],
          defaultSort: LOTS_DEFAULT_SORT,
          sort: lotsSortState(typeof search.sort === "string" ? search.sort : undefined),
          onSortChange: (sort) => navigate(lotsSortHref(search, sort)),
          rowHref: recordHref,
          ...(operations.length > 0
            ? {
                selectedIds: selected,
                onSelectedIdsChange: setSelected,
                bulkNoun: { one: "lot", other: "lots" },
                bulkActions: (chosen: LotsStaffRow[]) => (
                  <StaffBulkOperations
                    operations={operations}
                    selectedIds={chosen.map((row) => row.id)}
                    onClear={() => setSelected(new Set())}
                    noun={{ one: "lot", other: "lots" }}
                  />
                ),
              }
            : {}),
          rowActions: {
            label: (row) => `Actions for lot ${row.title}`,
            actions: (row) => [
              { id: "page", label: "Open lot page", href: recordHref(row) },
              ...(props.canManageCatalog
                ? [{ id: "edit", label: "Edit lot", href: row.editHref }]
                : []),
              ...(row.saleHref ? [{ id: "sale", label: "Open sale", href: row.saleHref }] : []),
              ...featureItem(row),
              ...lotActions.actionsFor(lotActionTarget(row)),
            ],
          },
        }}
        pageSize={{
          value: props.pageSize,
          onChange: (size) => navigate(lotsListHref(search, { limit: size })),
        }}
        pagination={props.pagination}
      />
      {lotActions.dialogs}
    </>
  );
}
