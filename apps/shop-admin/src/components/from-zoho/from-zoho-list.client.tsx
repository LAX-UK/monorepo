"use client";

import { SoldAttentionSection } from "@/components/from-zoho/sold-attention-section.client";
import {
  FROM_ZOHO_DESCRIPTION,
  FROM_ZOHO_TITLE,
  useQueueFrame,
} from "@/components/from-zoho/use-queue-frame.client";
import { useRegisterRowActions } from "@/components/from-zoho/use-register-row-actions.client";
import {
  CONFLICT_FIELD_LABEL,
  GAP_LABEL,
  GAP_OPTIONS,
  type ZohoQueueQuery,
  hasActiveZohoFilters,
  pageLinks,
  pageSummary,
  presentConflictValue,
  queueRecordHref,
  zohoQueueHref,
} from "@/server/domain/zoho-register.vm";
import type {
  AdminRegisterArtworkSummary,
  AdminRegisterConflictItem,
  AdminRegisterConflictList,
  AdminRegisterNewList,
  AdminSoldAttentionList,
} from "@auction/shop-contracts";
import {
  type DataColumn,
  FilterSheet,
  ListPage,
  PrimaryCell,
  StaffDate,
  StatusBadge,
} from "@auction/staff-ui";
import Link from "next/link";
import { useCallback, useMemo } from "react";

export function artworkCell(row: AdminRegisterArtworkSummary, href: string) {
  return (
    <PrimaryCell href={href} Link={Link} secondary={`${row.artistName} · ${row.stockCode}`}>
      {row.title}
    </PrimaryCell>
  );
}

/** A queue's record addresses, each remembering the tab, filters and page it was opened from. */
export function useQueueRecordHref(query: ZohoQueueQuery) {
  return useCallback((registerId: string) => queueRecordHref(query, registerId), [query]);
}

const MISSING_COLUMN: DataColumn<AdminRegisterArtworkSummary> = {
  id: "missing",
  header: "What is missing",
  width: "280px",
  mobile: "meta",
  truncate: false,
  cell: (row) =>
    row.missing.length === 0 ? (
      <StatusBadge tone="success">Nothing missing</StatusBadge>
    ) : (
      <span className="flex flex-wrap gap-1">
        {row.missing.map((gap) => (
          <StatusBadge key={gap} tone="warning">
            {GAP_LABEL[gap]}
          </StatusBadge>
        ))}
      </span>
    ),
};

/**
 * Artworks that came in from Zoho and are not offered anywhere yet, on the staff list template:
 * what each one still lacks, filters for artist and for one missing part, and a link to each
 * record. Catalogue details are changed in Zoho; each row's "…" menu offers the artwork on
 * lax art or at auction from here.
 */
export function NewFromZohoList({
  query,
  page,
  zohoUrlTemplate = null,
  unlinked = 0,
  bidAdminUrl = null,
}: {
  query: ZohoQueueQuery;
  page: AdminRegisterNewList;
  zohoUrlTemplate?: string | null;
  /** lax art originals not linked to Zoho yet; the Link lax art tab shows while there are any. */
  unlinked?: number;
  /** Where Bid admin lives, for a person who can open it. */
  bidAdminUrl?: string | null;
}) {
  const { pending, navigate, ListLink, views } = useQueueFrame(query, page.counts, unlinked);
  const filtered = hasActiveZohoFilters(query);
  const recordHref = useQueueRecordHref(query);
  const artistName = page.artists.find((artist) => artist.code === query.artist)?.name;

  const columns = useMemo<DataColumn<AdminRegisterArtworkSummary>[]>(
    () => [
      {
        id: "artwork",
        header: "Artwork",
        mobile: "title",
        cell: (row) => artworkCell(row, recordHref(row.registerId)),
      },
      MISSING_COLUMN,
      {
        id: "edited",
        header: "Zoho last edited",
        width: "150px",
        mobile: "meta",
        truncate: false,
        cell: (row) => <StaffDate value={row.zohoModifiedAt} />,
      },
    ],
    [recordHref],
  );

  const activeFilters = [
    ...(query.artist
      ? [
          {
            id: "artist",
            label: `Artist: ${artistName ?? query.artist}`,
            onRemove: () => navigate(zohoQueueHref(query, { artist: null })),
          },
        ]
      : []),
    ...(query.missing
      ? [
          {
            id: "missing",
            label: `Missing: ${GAP_LABEL[query.missing].toLowerCase()}`,
            onRemove: () => navigate(zohoQueueHref(query, { missing: null })),
          },
        ]
      : []),
  ];
  const links = pageLinks(query, page);
  const { actionsFor, dialogs } = useRegisterRowActions({
    navigate,
    zohoUrlTemplate,
    bidAdminUrl,
    recordHref,
  });

  return (
    <>
      <ListPage<AdminRegisterArtworkSummary>
        title={FROM_ZOHO_TITLE}
        description={FROM_ZOHO_DESCRIPTION}
        Link={ListLink}
        listKey="from-zoho-new"
        views={views}
        filters={
          <FilterSheet
            title="Filter new artworks"
            sections={[
              {
                kind: "radio",
                id: "artist",
                label: "Artist",
                anyLabel: "Any artist",
                options: page.artists.map((artist) => ({
                  value: artist.code,
                  label: `${artist.name} (${artist.count})`,
                })),
                value: query.artist ?? "",
              },
              {
                kind: "radio",
                id: "missing",
                label: "Missing",
                anyLabel: "Anything",
                options: GAP_OPTIONS,
                value: query.missing ?? "",
              },
            ]}
            onApply={(values) =>
              navigate(
                zohoQueueHref(query, {
                  artist: (values.artist as string) || null,
                  missing: (values.missing as ZohoQueueQuery["missing"] | "") || null,
                }),
              )
            }
          />
        }
        activeFilters={activeFilters}
        onClearFilters={() => navigate(zohoQueueHref({}))}
        loading={pending}
        filtered={filtered}
        empty={{
          illustration: "plinth",
          title: "Nothing new from Zoho",
          description:
            "Artworks that come in from Zoho and are not offered anywhere yet appear here.",
        }}
        noResults={{ noun: "artworks" }}
        table={{
          columns,
          data: page.items,
          getRowId: (row) => row.registerId,
          defaultDensity: "comfortable",
          onRowOpen: (row) => navigate(recordHref(row.registerId)),
          rowActions: {
            label: (row) => `Actions for ${row.title}`,
            actions: (row) => actionsFor(row, true),
          },
        }}
        pagination={
          page.items.length > 0
            ? { summary: pageSummary(page), prevLabel: "Previous page", ...links }
            : null
        }
      />
      {dialogs}
    </>
  );
}

/** Conflicts waiting for a decision: what differs and the value each side holds. */
export function NeedsDecisionList({
  query,
  page,
  attention,
  bidAdminUrl = null,
  unlinked = 0,
  zohoUrlTemplate = null,
}: {
  query: ZohoQueueQuery;
  page: AdminRegisterConflictList;
  /** Artworks Zoho says are sold that are still for sale; they come before the conflicts. */
  attention?: AdminSoldAttentionList;
  bidAdminUrl?: string | null;
  unlinked?: number;
  zohoUrlTemplate?: string | null;
}) {
  const { pending, navigate, ListLink, views } = useQueueFrame(query, page.counts, unlinked);
  // A conflict is settled on the record, so a row offers no new listing from here.
  const recordHref = useQueueRecordHref(query);
  const { actionsFor, dialogs } = useRegisterRowActions({
    navigate,
    zohoUrlTemplate,
    bidAdminUrl: null,
    recordHref,
  });
  const links = pageLinks(query, page);

  const columns = useMemo<DataColumn<AdminRegisterConflictItem>[]>(
    () => [
      {
        id: "artwork",
        header: "Artwork",
        mobile: "title",
        cell: (row) => artworkCell(row.artwork, recordHref(row.artwork.registerId)),
      },
      {
        id: "differs",
        header: "What differs",
        width: "160px",
        mobile: "badge",
        truncate: false,
        cell: (row) => (
          <StatusBadge tone="warning">{CONFLICT_FIELD_LABEL[row.conflict.field]}</StatusBadge>
        ),
      },
      {
        id: "zoho",
        header: "In Zoho",
        width: "210px",
        mobile: "meta",
        cell: (row) => presentConflictValue(row.conflict.field, row.conflict.zohoValue) ?? "Empty",
      },
      {
        id: "lax",
        header: "In lax",
        width: "210px",
        mobile: "meta",
        cell: (row) => presentConflictValue(row.conflict.field, row.conflict.laxValue) ?? "Empty",
      },
      {
        id: "edited",
        header: "Zoho last edited",
        width: "150px",
        hideBelow: "lg",
        truncate: false,
        cell: (row) => <StaffDate value={row.conflict.zohoModifiedAt} />,
      },
    ],
    [recordHref],
  );

  return (
    <>
      <ListPage<AdminRegisterConflictItem>
        title={FROM_ZOHO_TITLE}
        description={FROM_ZOHO_DESCRIPTION}
        Link={ListLink}
        listKey="from-zoho-decisions"
        views={views}
        loading={pending}
        filtered={false}
        {...(attention && attention.items.length > 0
          ? {
              notice: (
                <SoldAttentionSection
                  items={attention.items}
                  bidAdminUrl={bidAdminUrl}
                  zohoUrlTemplate={zohoUrlTemplate}
                />
              ),
            }
          : {})}
        empty={{
          illustration: "plinth",
          title: attention?.emptyMessage ?? "Nothing needs attention. Zoho and lax agree.",
          description:
            "When Zoho and lax disagree about an artwork, it appears here with both versions.",
        }}
        noResults={{ noun: "conflicts" }}
        table={{
          columns,
          data: page.items,
          getRowId: (row) => row.conflict.conflictId,
          defaultDensity: "comfortable",
          onRowOpen: (row) => navigate(recordHref(row.artwork.registerId)),
          rowActions: {
            label: (row) => `Actions for ${row.artwork.title}`,
            actions: (row) => actionsFor(row.artwork, false),
          },
        }}
        pagination={
          page.items.length > 0
            ? { summary: pageSummary(page), prevLabel: "Previous page", ...links }
            : null
        }
      />
      {dialogs}
    </>
  );
}
