"use client";

import { RelatedRecordsSection } from "@/components/admin/people/related-records-section";
import type { BidStanding } from "@/lib/admin/reoffer/bid-standing";
import type {
  LotBidTableRow,
  LotScheduledMaximumRow,
} from "@/lib/data/view-models/lot-bids-tab.vm";
import {
  type DataColumn,
  PersonCell,
  StaffDate,
  type StaffLinkComponent,
  StaffMoney,
  StatusBadge,
  parsePoundsToPence,
  rowActionsColumn,
} from "@auction/staff-ui";
import { UserRound } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

const NextLink: StaffLinkComponent = Link;

type Props = {
  lotId: string;
  rows: LotBidTableRow[];
  /** Only the latest bids were loaded. */
  capped?: boolean;
  /** Bids an offer or the buyer default changed, by bid id. */
  standings?: Readonly<Record<string, BidStanding>>;
  /** Maximums left before the lot opened, which the saleroom bids for the bidder from the opening. */
  scheduledMaximums?: readonly LotScheduledMaximumRow[];
};

function pence(amount: string | null): number | null {
  if (!amount) return null;
  const parsed = parsePoundsToPence(amount);
  return parsed.ok ? parsed.pence : null;
}

function buildColumns(
  standings: Readonly<Record<string, BidStanding>>,
): DataColumn<LotBidTableRow>[] {
  return [
    {
      id: "amount",
      header: "Amount",
      numeric: true,
      width: "140px",
      sortable: true,
      defaultSortDirection: "desc",
      sortValue: (row) => pence(row.amount),
      mobile: "title",
      cell: (row) => <StaffMoney minor={pence(row.amount)} />,
    },
    {
      id: "state",
      header: "Standing",
      width: "120px",
      mobile: "badge",
      cell: (row) => {
        const standing = standings[row.id];
        if (standing) return <StatusBadge tone={standing.tone}>{standing.label}</StatusBadge>;
        return row.isWinning ? (
          <StatusBadge tone="success">Winning</StatusBadge>
        ) : (
          <span>Outbid</span>
        );
      },
    },
    {
      id: "bidder",
      header: "Bidder",
      mobile: "meta",
      cell: (row) => (
        <PersonCell
          name={row.bidderLabel}
          {...(row.bidderId ? { href: `/admin/clients/${row.bidderId}`, Link: NextLink } : {})}
        />
      ),
    },
    {
      id: "type",
      header: "Type",
      hideBelow: "md",
      cell: (row) =>
        row.isAutoBid ? (
          <span className="flex flex-col">
            <span>Automatic</span>
            {row.maxAutoBidAmount ? (
              <span className="text-staff-xs text-staff-muted">
                Up to <StaffMoney minor={pence(row.maxAutoBidAmount)} />
              </span>
            ) : null}
          </span>
        ) : (
          "Placed by the bidder"
        ),
    },
    {
      id: "placed",
      header: "Placed",
      width: "180px",
      sortable: true,
      defaultSortDirection: "desc",
      sortValue: (row) => new Date(row.placedAtIso).getTime(),
      mobile: "meta",
      cell: (row) => <StaffDate value={row.placedAtIso} withTime />,
    },
    rowActionsColumn<LotBidTableRow>({
      label: (row) => `Actions for the bid from ${row.bidderLabel}`,
      Link: NextLink,
      actions: (row) =>
        row.bidderId
          ? [
              {
                id: "bidder",
                label: "Open bidder",
                icon: UserRound,
                href: `/admin/clients/${row.bidderId}`,
              },
            ]
          : [],
    }),
  ];
}

function buildScheduledColumns(): DataColumn<LotScheduledMaximumRow>[] {
  return [
    {
      id: "maximum",
      header: "Maximum",
      numeric: true,
      width: "140px",
      sortable: true,
      defaultSortDirection: "desc",
      sortValue: (row) => pence(row.maxAmount),
      mobile: "title",
      cell: (row) => <StaffMoney minor={pence(row.maxAmount)} />,
    },
    {
      id: "state",
      header: "Standing",
      width: "120px",
      mobile: "badge",
      cell: () => <StatusBadge tone="info">Scheduled</StatusBadge>,
    },
    {
      id: "bidder",
      header: "Bidder",
      mobile: "meta",
      cell: (row) => (
        <PersonCell
          name={row.bidderLabel}
          href={`/admin/clients/${row.bidderId}`}
          Link={NextLink}
        />
      ),
    },
    {
      id: "placed",
      header: "Left",
      width: "180px",
      sortable: true,
      defaultSortDirection: "desc",
      sortValue: (row) => new Date(row.placedAtIso).getTime(),
      mobile: "meta",
      cell: (row) => <StaffDate value={row.placedAtIso} withTime />,
    },
    rowActionsColumn<LotScheduledMaximumRow>({
      label: (row) => `Actions for the maximum from ${row.bidderLabel}`,
      Link: NextLink,
      actions: (row) => [
        {
          id: "bidder",
          label: "Open bidder",
          icon: UserRound,
          href: `/admin/clients/${row.bidderId}`,
        },
      ],
    }),
  ];
}

/**
 * Every bid on the lot, newest first, with who placed it and whether it is winning; below it,
 * the maximums left before the lot opened, which are bid for the bidder from the opening.
 */
export function LotBidsTabBoard({
  rows,
  capped = false,
  standings = {},
  scheduledMaximums = [],
}: Props) {
  const columns = useMemo(() => buildColumns(standings), [standings]);
  const scheduledColumns = useMemo(buildScheduledColumns, []);
  return (
    <div className="flex flex-col gap-4">
      <BidsSection rows={rows} capped={capped} columns={columns} />
      {scheduledMaximums.length > 0 ? (
        <RelatedRecordsSection<LotScheduledMaximumRow>
          title="Scheduled maximums (before the lot opens)"
          description="Left by bidders ahead of the sale. Each is bid for the bidder from the opening, up to the maximum."
          label="Scheduled maximums on this lot"
          columns={scheduledColumns}
          data={scheduledMaximums}
          getRowId={(row) => row.id}
          rowHref={(row) => `/admin/clients/${row.bidderId}`}
          defaultSort={{ columnId: "maximum", direction: "desc" }}
          density="comfortable"
          empty={{ title: "No scheduled maximums", description: "" }}
        />
      ) : null}
    </div>
  );
}

function BidsSection({
  rows,
  capped,
  columns,
}: {
  rows: LotBidTableRow[];
  capped: boolean;
  columns: DataColumn<LotBidTableRow>[];
}) {
  return (
    <RelatedRecordsSection<LotBidTableRow>
      title="Bids"
      label="Bids on this lot"
      columns={columns}
      data={rows}
      getRowId={(row) => row.id}
      rowHref={(row) => (row.bidderId ? `/admin/clients/${row.bidderId}` : null)}
      defaultSort={{ columnId: "placed", direction: "desc" }}
      density="comfortable"
      empty={{
        title: "No bids yet",
        description: "Bids appear here once the lot is open and bidders place them.",
      }}
      {...(capped ? { footer: "Showing the latest 100 bids." } : {})}
    />
  );
}
