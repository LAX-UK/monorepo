"use client";

import {
  type PersonActionTarget,
  mayModerateTarget,
  usePersonActions,
} from "@/components/admin/people/use-person-actions";
import { StaffBulkOperations } from "@/components/admin/staff/staff-bulk-operations";
import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import { ExportButton } from "@/components/exports/export-button";
import { getUserBulkOperations } from "@/lib/admin/bulk-ops/users";
import {
  CLIENT_EMAIL_FILTERS,
  CLIENT_IDENTITY_FILTERS,
  CLIENT_PERSONA_FILTERS,
  type ClientsListSearch,
  type ClientsStaffRow,
  clientsListHref,
  clientsSort,
  clientsSortHref,
  clientsSortState,
  clientsTeamViews,
} from "@/lib/admin/people/clients-staff-list.vm";
import {
  LAX_AUCTIONS_COLUMN_LABEL,
  LAX_AUCTIONS_FILTER_OPTIONS,
  LAX_AUCTIONS_JOINED_VIA_LABEL,
  LAX_AUCTIONS_RANGE_PRESETS,
  type LaxAuctionsRecording,
  laxFirstCell,
  laxPhoneLines,
  recordedFromLabel,
} from "@/lib/admin/people/lax-auctions-clients";
import { createSavedViewsPort } from "@/lib/admin/saved-views-port";
import {
  type DataColumn,
  DataViews,
  FilterSheet,
  ListPage,
  PersonCell,
  StackedCell,
  StaffDate,
  StatusBadge,
  TableSearch,
  staffButtonVariants,
  useSavedViews,
} from "@auction/staff-ui";
import { type ReactNode, useMemo, useState } from "react";

export type ClientsStaffListProps = {
  rows: ClientsStaffRow[];
  search: ClientsListSearch;
  counts: { total: number; active: number; suspended: number };
  filterChips: Array<{ id: string; label: string; clearHref: string }>;
  pageSize: number;
  pagination: { summary: string; prevHref: string | null; nextHref: string | null } | null;
  canModerate: boolean;
  canModerateStaff: boolean;
  canManageRoles: boolean;
  exportFilters: Record<string, unknown>;
  loadError: string | null;
  /**
   * LAX Auctions facts, once recording has started and for roles that may open Clients: the
   * filter section, range, column and team view show only with this. Null hides them all.
   */
  laxAuctions?: LaxAuctionsRecording | null;
  /** What the action that sent staff here has to say, shown under the header. */
  notice?: ReactNode;
  filtered: boolean;
};

const str = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export function clientActionTarget(row: ClientsStaffRow): PersonActionTarget {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    staffRole: row.staffRole,
    staffRoles: row.staffRoles,
    suspended: row.suspended,
    twoFactorEnabled: row.twoFactor,
    holdsLaxAdminRole: row.holdsLaxAdminRole,
  };
}

/** The "First LAX Auctions sign-in" cell: the date it sorts by, with the joined fact under it. */
function LaxFirstSignInCell({ row }: { row: ClientsStaffRow }) {
  const cell = laxFirstCell({ joinedAt: row.laxJoinedAt, firstSignedInAt: row.laxFirstSignedInAt });
  if (cell.kind === "none") {
    return (
      <span className="text-staff-subtle">
        <span aria-hidden>—</span>
        <span className="sr-only">Not recorded</span>
      </span>
    );
  }
  const joinedVia = cell.joinedVia ? LAX_AUCTIONS_JOINED_VIA_LABEL : null;
  return (
    <StackedCell secondary={joinedVia}>
      {cell.kind === "date" ? (
        <StaffDate value={cell.at} />
      ) : (
        <span className="text-staff-muted">Not yet</span>
      )}
    </StackedCell>
  );
}

/** The phone row's line about the first sign-in; nothing recorded leaves the line out. */
function LaxFirstSignInPhoneLine({ row }: { row: ClientsStaffRow }) {
  const lines = laxPhoneLines({
    joinedAt: row.laxJoinedAt,
    firstSignedInAt: row.laxFirstSignedInAt,
  });
  if (!lines) return null;
  if (lines.first.kind === "not-yet") return <span>No LAX Auctions sign-in yet</span>;
  return (
    <span>
      {LAX_AUCTIONS_COLUMN_LABEL} <StaffDate value={lines.first.at} />
    </span>
  );
}

/**
 * The phone row's Joined line once recording has started: "Joined Thu 25 Feb", with "via LAX
 * Auctions" after it when the account joined there. It is its own item in the kit's wrapping meta
 * row, so the gap sets it off from the identity status and no separator can start or end a line.
 * Every row reads the same way and the item itself stays on one line.
 */
function JoinedPhoneLine({ row }: { row: ClientsStaffRow }) {
  const lines = laxPhoneLines({
    joinedAt: row.laxJoinedAt,
    firstSignedInAt: row.laxFirstSignedInAt,
  });
  return (
    <span className="whitespace-nowrap">
      Joined <StaffDate value={row.joinedAt} />
      {lines?.joinedVia ? " via LAX Auctions" : null}
    </span>
  );
}

const VIEW_EMPTY: Record<string, { title: string; description: string }> = {
  all: {
    title: "No clients yet",
    description: "Client accounts appear here once people sign up.",
  },
  active: {
    title: "No active clients",
    description: "Clients who can sign in, bid and buy appear here.",
  },
  suspended: {
    title: "No suspended clients",
    description: "When an account is suspended it appears here until it is unsuspended.",
  },
};

/**
 * Client accounts on the staff list template: views by account standing with counts, saved and
 * team views, search, a filter sheet for identity, email and sign-up type, server sorting (newest
 * first by default) and bulk suspend for roles that may moderate. A row opens the client's page,
 * remembering this list (`?list=`) for its breadcrumb and record pager; Cmd-click, middle-click
 * and Cmd+Enter open it in a new tab. Every row's `…` menu holds the account actions, each
 * confirmed first.
 */
export function ClientsStaffList(props: ClientsStaffListProps) {
  const { rows, search, filtered } = props;
  const { pending, navigate, Link: ListLink } = useStaffListNavigation();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const person = usePersonActions({
    canModerate: props.canModerate,
    canModerateStaff: props.canModerateStaff,
    canManageRoles: props.canManageRoles,
  });
  const port = useMemo(() => createSavedViewsPort("bid-admin.clients"), []);
  const saved = useSavedViews("bid-admin.clients", port, {
    legacyStorageKey: "staff.views.bid-clients",
  });
  const lax = props.laxAuctions ?? null;
  const showLax = lax !== null;
  const teamViews = useMemo(() => clientsTeamViews({ laxAuctions: showLax }), [showLax]);
  const operations = useMemo(
    () => (props.canModerate ? getUserBulkOperations() : []),
    [props.canModerate],
  );
  const status = str(search.status);
  const currentQuery = clientsListHref(search, {}).split("?")[1] ?? "";
  const q = str(search.q);

  const columns = useMemo<DataColumn<ClientsStaffRow>[]>(() => {
    // The first LAX Auctions sign-in sits before Joined; its phone line is a column of its own.
    const laxColumns: DataColumn<ClientsStaffRow>[] = showLax
      ? [
          {
            id: "laxFirst",
            header: LAX_AUCTIONS_COLUMN_LABEL,
            width: "168px",
            hideBelow: "lg",
            sortable: true,
            defaultSortDirection: "desc",
            mobile: "hidden",
            truncate: false,
            cell: (row) => <LaxFirstSignInCell row={row} />,
          },
          {
            id: "laxFirstPhone",
            header: LAX_AUCTIONS_COLUMN_LABEL,
            phoneOnly: true,
            mobile: "detail",
            cell: (row) => <LaxFirstSignInPhoneLine row={row} />,
          },
        ]
      : [];
    const laxJoinedPhoneColumns: DataColumn<ClientsStaffRow>[] = showLax
      ? [
          {
            id: "joinedPhone",
            header: "Joined",
            phoneOnly: true,
            mobile: "meta",
            cell: (row) => <JoinedPhoneLine row={row} />,
          },
        ]
      : [];
    return [
      {
        id: "name",
        header: "Client",
        mobile: "title",
        sortable: true,
        defaultSortDirection: "asc",
        cell: (row) => (
          <PersonCell
            name={row.name}
            secondary={row.emailVerified ? row.email : `${row.email} · not verified`}
            href={row.href}
            Link={ListLink}
          />
        ),
      },
      {
        id: "account",
        header: "Account",
        width: "168px",
        mobile: "badge",
        truncate: false,
        cell: (row) => <StatusBadge tone={row.account.tone}>{row.account.label}</StatusBadge>,
      },
      {
        id: "identity",
        header: "Identity",
        width: "140px",
        hideBelow: "md",
        mobile: "meta",
        truncate: false,
        cell: (row) => <StatusBadge tone={row.identity.tone}>{row.identity.label}</StatusBadge>,
      },
      {
        id: "persona",
        header: "Signed up as",
        width: "136px",
        hideBelow: "lg",
        mobile: "hidden",
        cell: (row) => row.persona,
      },
      {
        id: "twoFactor",
        header: "Two-step",
        width: "104px",
        hideBelow: "xl",
        mobile: "hidden",
        cell: (row) => (row.twoFactor ? "On" : "Off"),
      },
      ...laxColumns,
      {
        id: "joined",
        header: "Joined",
        width: "128px",
        sortable: true,
        defaultSortDirection: "desc",
        mobile: showLax ? "hidden" : "meta",
        truncate: false,
        cell: (row) => <StaffDate value={row.joinedAt} />,
      },
      ...laxJoinedPhoneColumns,
    ];
  }, [ListLink, showLax]);

  const views = [
    { id: "all", label: "All", status: null, count: props.counts.total },
    { id: "active", label: "Active", status: "active", count: props.counts.active },
    { id: "suspended", label: "Suspended", status: "suspended", count: props.counts.suspended },
  ].map((view) => ({
    id: view.id,
    label: view.label,
    href: clientsListHref(search, { status: view.status }),
    count: view.count,
  }));
  const activeView = status || "all";
  const clearHref = clientsListHref(search, {
    q: null,
    kycStatus: null,
    kycStatuses: null,
    emailVerified: null,
    persona: null,
    deletionRequested: null,
    hasMobile: null,
    createdFrom: null,
    createdTo: null,
    kycVerifiedFrom: null,
    kycVerifiedTo: null,
    suspended: null,
    laxAuctions: null,
    laxFirstFrom: null,
    laxFirstTo: null,
  });

  return (
    <>
      <ListPage<ClientsStaffRow>
        title="Clients"
        description="Collector and seller accounts. Open a client to see their activity, identity checks and account controls."
        Link={ListLink}
        listKey="bid-admin.clients"
        exportAction={
          <ExportButton
            entityType="clients"
            filters={props.exportFilters}
            className={staffButtonVariants({ variant: "secondary", size: "sm" })}
          />
        }
        views={
          <DataViews
            views={views}
            activeId={activeView}
            Link={ListLink}
            team={teamViews}
            saved={saved}
            savedHref={(view) => `/admin/clients?${view.query}`}
            currentQuery={currentQuery}
          />
        }
        search={
          <TableSearch
            key={q}
            fullWidth
            label="Search clients"
            placeholder="Search by name or email"
            value={q}
            onSearch={(next) => navigate(clientsListHref(search, { q: next || null }))}
          />
        }
        filters={
          <FilterSheet
            title="Filter clients"
            {...(lax
              ? {
                  description: `LAX Auctions recorded from ${recordedFromLabel(lax.recordedFrom)}.`,
                }
              : {})}
            sections={[
              {
                kind: "radio",
                id: "kycStatus",
                label: "Identity",
                anyLabel: "Any identity status",
                options: CLIENT_IDENTITY_FILTERS,
                value: str(search.kycStatus),
              },
              {
                kind: "radio",
                id: "emailVerified",
                label: "Email",
                anyLabel: "Verified or not",
                options: CLIENT_EMAIL_FILTERS,
                value: str(search.emailVerified),
              },
              {
                kind: "radio",
                id: "persona",
                label: "Signed up as",
                anyLabel: "Anyone",
                options: CLIENT_PERSONA_FILTERS,
                value: str(search.persona),
              },
              ...(showLax
                ? [
                    {
                      kind: "radio" as const,
                      id: "laxAuctions",
                      label: "LAX Auctions",
                      anyLabel: "Any",
                      options: LAX_AUCTIONS_FILTER_OPTIONS,
                      value: str(search.laxAuctions),
                    },
                  ]
                : []),
              {
                kind: "date-range",
                id: "joined",
                label: "Joined",
                value: { from: str(search.createdFrom), to: str(search.createdTo) },
              },
              ...(showLax
                ? [
                    {
                      kind: "date-range" as const,
                      id: "laxFirst",
                      label: LAX_AUCTIONS_COLUMN_LABEL,
                      value: { from: str(search.laxFirstFrom), to: str(search.laxFirstTo) },
                      presets: LAX_AUCTIONS_RANGE_PRESETS,
                    },
                  ]
                : []),
            ]}
            onApply={(values) => {
              const joined = values.joined as { from: string; to: string };
              navigate(
                clientsListHref(search, {
                  kycStatus: (values.kycStatus as string) || null,
                  kycStatuses: null,
                  emailVerified: (values.emailVerified as string) || null,
                  persona: (values.persona as string) || null,
                  createdFrom: joined.from || null,
                  createdTo: joined.to || null,
                  // Hidden sections leave a link's own LAX Auctions filters as they are.
                  ...(showLax
                    ? {
                        laxAuctions: (values.laxAuctions as string) || null,
                        laxFirstFrom: (values.laxFirst as { from: string }).from || null,
                        laxFirstTo: (values.laxFirst as { to: string }).to || null,
                      }
                    : {}),
                }),
              );
            }}
          />
        }
        activeFilters={props.filterChips.map((chip) => ({
          id: chip.id,
          label: chip.label,
          onRemove: () => navigate(chip.clearHref),
        }))}
        onClearFilters={() => navigate(clearHref)}
        loading={pending}
        notice={props.notice}
        filtered={filtered}
        error={
          props.loadError
            ? {
                title: "Clients did not load",
                description: props.loadError,
                onRetry: () => navigate(clientsListHref(search, {})),
              }
            : null
        }
        empty={VIEW_EMPTY[activeView] ?? (VIEW_EMPTY.all as { title: string; description: string })}
        noResults={{ noun: "clients" }}
        table={{
          columns,
          data: rows,
          getRowId: (row) => row.id,
          // The client cell carries the email as a second line, which needs 44px rows.
          defaultDensity: "comfortable",
          defaultHiddenColumns: ["twoFactor"],
          defaultSort: clientsSort.defaultSort,
          sort: clientsSortState(str(search.sort), { laxAuctions: showLax }),
          onSortChange: (sort) => navigate(clientsSortHref(search, sort)),
          rowHref: (row) => row.href,
          // The API refuses a whole batch that includes staff, so leave them out of the selection.
          isRowSelectable: (row) =>
            mayModerateTarget(props.canModerateStaff, clientActionTarget(row)),
          ...(operations.length > 0
            ? {
                selectedIds: selected,
                onSelectedIdsChange: setSelected,
                bulkNoun: { one: "client", other: "clients" },
                bulkActions: (chosen: ClientsStaffRow[]) => (
                  <StaffBulkOperations
                    operations={operations}
                    selectedIds={chosen.map((row) => row.id)}
                    onClear={() => setSelected(new Set())}
                    noun={{ one: "client", other: "clients" }}
                  />
                ),
              }
            : {}),
          rowActions: {
            label: (row) => `Actions for ${row.name}`,
            actions: (row) => person.actionsFor(clientActionTarget(row)),
          },
        }}
        pageSize={{
          value: props.pageSize,
          onChange: (size) => navigate(clientsListHref(search, { limit: size })),
        }}
        pagination={props.pagination}
      />
      {person.dialogs}
    </>
  );
}
