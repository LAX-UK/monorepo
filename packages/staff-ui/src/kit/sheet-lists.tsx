"use client";

import * as React from "react";
import { DataTable } from "../data/data-table.js";
import { FilterSheet, type FilterSheetSection } from "../data/filter-sheet.js";
import type { SavedViewsControls } from "../data/saved-views.js";
import { DataViews, TableSearch } from "../data/toolbar.js";
import { ViewsMenu } from "../data/views-menu.js";
import { EmptyState, ErrorState, NoResultsState } from "../display/states.js";
import { StaffButton } from "../primitives/button.js";
import { ListPage } from "../templates/list-page.js";
import { COLUMNS, Link, OPTIONS, ROWS } from "./kit-data.js";
import { KitSection, KitState } from "./kit-frame.js";

const noop = () => undefined;

const VIEWS = [
  { id: "all", label: "All", href: "#all", count: 3 },
  { id: "overdue", label: "Overdue", href: "#overdue", count: 1, countLabel: "1 overdue" },
  { id: "paid", label: "Paid", href: "#paid" },
] as const;

const TEAM = [{ id: "t1", label: "Finance review", query: "status=overdue", href: "#finance" }];

function savedViews(
  status: SavedViewsControls["status"],
  views: SavedViewsControls["views"],
): SavedViewsControls {
  const ok = async () => ({ ok: true }) as const;
  return { views, status, reload: noop, save: ok, rename: ok, remove: ok, move: ok };
}

const SECTIONS: readonly FilterSheetSection[] = [
  {
    kind: "checklist",
    id: "status",
    label: "Status",
    options: [
      { value: "open", label: "Open", count: 1 },
      { value: "paid", label: "Paid", count: 1 },
      { value: "overdue", label: "Overdue", count: 1 },
    ],
    value: ["overdue"],
  },
  { kind: "date-range", id: "issued", label: "Issued", value: { from: "", to: "" } },
  { kind: "entity", id: "client", label: "Client", value: "", options: OPTIONS },
];

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 overflow-hidden rounded-staff-md">{children}</div>;
}

function TableStates() {
  const [selected, setSelected] = React.useState<Set<string>>(new Set(["1"]));
  const base = { label: "Invoices", columns: COLUMNS, getRowId: (row: { id: string }) => row.id };
  return (
    <>
      <KitState label="Default">
        <Frame>
          <DataTable
            {...base}
            data={ROWS}
            defaultSort={{ columnId: "reference", direction: "desc" }}
          />
        </Frame>
      </KitState>
      <KitState label="Selected rows">
        <Frame>
          <DataTable
            {...base}
            data={ROWS}
            selectedIds={selected}
            onSelectedIdsChange={setSelected}
            bulkActions={() => <StaffButton size="sm">Send reminder</StaffButton>}
            bulkNoun={{ one: "invoice", other: "invoices" }}
          />
        </Frame>
      </KitState>
      <KitState label="Loading">
        <Frame>
          <DataTable {...base} data={[]} loading />
        </Frame>
      </KitState>
      <KitState label="Empty">
        <Frame>
          <DataTable
            {...base}
            data={[]}
            empty={
              <EmptyState
                size="compact"
                title="No invoices yet"
                description="Invoices appear here once a lot sells."
              />
            }
          />
        </Frame>
      </KitState>
      <KitState label="No results">
        <Frame>
          <DataTable
            {...base}
            data={[]}
            empty={
              <NoResultsState
                size="compact"
                title="No invoices match"
                action={<StaffButton size="sm">Clear filters</StaffButton>}
              />
            }
          />
        </Frame>
      </KitState>
      <KitState label="Error">
        <Frame>
          <DataTable
            {...base}
            data={[]}
            error={
              <ErrorState
                size="compact"
                title="Invoices could not load"
                action={<StaffButton size="sm">Try again</StaffButton>}
              />
            }
          />
        </Frame>
      </KitState>
    </>
  );
}

export function SheetDataTable() {
  return (
    <KitSection
      id="kit-data-table"
      title="DataTable"
      description="Sortable columns, row links, selection with the bulk-action bar, and the loading, empty, no-results and error bodies."
    >
      <TableStates />
    </KitSection>
  );
}

const listBase = {
  title: "Invoices",
  description: "What buyers owe, and what has been paid.",
  Link,
  table: { columns: COLUMNS, data: ROWS, getRowId: (row: { id: string }) => row.id },
  filtered: false,
  empty: { title: "No invoices yet", description: "Invoices appear here once a lot sells." },
  noResults: { noun: "invoices" },
};

export function SheetListPage() {
  const toolbar = {
    views: <DataViews views={VIEWS} activeId="all" Link={Link} />,
    search: (
      <TableSearch
        label="Search invoices"
        placeholder="Search invoices"
        value=""
        onSearch={noop}
        fullWidth
      />
    ),
    filters: <FilterSheet sections={SECTIONS} onApply={noop} />,
  };
  return (
    <KitSection
      id="kit-list-page"
      title="ListPage"
      description="The one list frame: header, attention, metrics, views, search, filters, table and pagination, in every state."
    >
      <KitState label="Default">
        <ListPage
          {...listBase}
          listKey="kit-invoices-default"
          {...toolbar}
          primaryAction={<StaffButton variant="primary">New invoice</StaffButton>}
          attention={[{ id: "o", label: "invoices overdue", count: 1, href: "#overdue" }]}
          metrics={{
            label: "Invoice figures",
            period: "Last 30 days",
            items: [
              { id: "o", label: "Open", value: "12" },
              { id: "p", label: "Paid", value: "48" },
            ],
          }}
          pagination={{ summary: "1–3 of 3", prevHref: null, nextHref: null }}
        />
      </KitState>
      <KitState label="Loading">
        <ListPage {...listBase} listKey="kit-invoices-loading" {...toolbar} loading />
      </KitState>
      <KitState label="Empty">
        <ListPage
          {...listBase}
          listKey="kit-invoices-empty"
          table={{ ...listBase.table, data: [] }}
        />
      </KitState>
      <KitState label="No results">
        <ListPage
          {...listBase}
          listKey="kit-invoices-no-results"
          {...toolbar}
          filtered
          onClearFilters={noop}
          activeFilters={[{ id: "status", label: "Status: Overdue", onRemove: noop }]}
          table={{ ...listBase.table, data: [] }}
        />
      </KitState>
      <KitState label="Error">
        <ListPage
          {...listBase}
          listKey="kit-invoices-error"
          error={{ description: "The invoices did not load.", onRetry: noop }}
          table={{ ...listBase.table, data: [] }}
        />
      </KitState>
      <KitState label="Read only">
        <ListPage
          {...listBase}
          listKey="kit-invoices-read-only"
          access="read-only"
          roleLabel="Finance"
        />
      </KitState>
      <KitState label="No access">
        <ListPage
          {...listBase}
          listKey="kit-invoices-no-access"
          access="denied"
          requiredRole="Finance"
        />
      </KitState>
    </KitSection>
  );
}

export function SheetViewsAndFilters() {
  const mine = [{ id: "m1", label: "My overdue", query: "status=overdue" }];
  return (
    <KitSection
      id="kit-views"
      title="Views menu and filter sheet"
      description="The team's fixed views above the person's own, and every filter in one sheet."
    >
      <KitState label="Views menu, team and saved">
        <ViewsMenu
          team={TEAM}
          saved={savedViews("ready", mine)}
          activeViewId={null}
          Link={Link}
          savedHref={(v) => `#${v.id}`}
        />
      </KitState>
      <KitState label="Views menu, loading (open to see)">
        <ViewsMenu team={TEAM} saved={savedViews("loading", [])} activeViewId={null} Link={Link} />
      </KitState>
      <KitState label="Views menu, none saved (open to see)">
        <ViewsMenu team={TEAM} saved={savedViews("ready", [])} activeViewId="t1" Link={Link} />
      </KitState>
      <KitState label="Views menu, error (open to see)">
        <ViewsMenu team={TEAM} saved={savedViews("error", [])} activeViewId={null} Link={Link} />
      </KitState>
      <KitState label="Views menu, team only (open to see)">
        <ViewsMenu team={TEAM} activeViewId={null} Link={Link} />
      </KitState>
      <KitState label="Filter sheet, filters on (open to see)">
        <FilterSheet sections={SECTIONS} onApply={noop} />
      </KitState>
      <KitState label="Filter sheet, none on (open to see)">
        <FilterSheet
          sections={SECTIONS.map((s) => (s.kind === "checklist" ? { ...s, value: [] } : s))}
          onApply={noop}
        />
      </KitState>
    </KitSection>
  );
}
