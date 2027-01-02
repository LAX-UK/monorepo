"use client";

import { ExpectedGuestsPanel } from "@/components/admin/expected-guests-panel";
import { RelatedRecordsSection } from "@/components/admin/people/related-records-section";
import { useSaleRegistrationActions } from "@/components/admin/sale-detail/tabs/use-sale-registration-actions";
import { SaleroomCheckInPanel } from "@/components/admin/saleroom-check-in-panel";
import { downloadSaleRegistrationsCsv } from "@/lib/admin/export-sale-registrations-csv";
import { staffStatus } from "@/lib/admin/staff-kit-status";
import type { AdminExpectedGuestsSummary } from "@/lib/data/http/admin-expected-guests.server";
import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import { decimalToMinorUnits } from "@/lib/data/view-models/client-commerce-tab.vm";
import {
  REGISTRATION_SOURCE_LABEL,
  type SaleRegistrationsFilter,
  type SaleRegistrationsSource,
  filterSaleRegistrations,
  filterSaleRegistrationsBySource,
  matchesSaleRegistrationSearch,
  registrationBidderLabel,
  registrationCheckInStatus,
  saleRegistrationsFilters,
  saleRegistrationsSourceFilters,
} from "@/lib/data/view-models/sale-registrations-tab.vm";
import { CsvExportMenu } from "@auction/staff-ui";
import {
  type DataColumn,
  DataTableToolbar,
  EmptyState,
  ErrorState,
  PersonCell,
  Section,
  SegmentedControl,
  StaffDate,
  type StaffLinkComponent,
  StaffMoney,
  StatusBadge,
  TableSearch,
  formatStaffMoney,
  rowActionsColumn,
} from "@auction/staff-ui";
import type { Sale } from "@auction/types";
import { isSaleroomDeliveryMode, saleModeAllowsBidding } from "@auction/validators";
import Link from "next/link";
import { useMemo, useState } from "react";

const NextLink: StaffLinkComponent = Link;

const ONLINE_BIDDERS_EMPTY = {
  title: "No online bidders yet",
  description: "Bidders who don't need to register get a paddle when they first bid.",
} as const;

type Props = {
  saleId: string;
  sale: Sale;
  liveish: boolean;
  rows: AdminSaleRegistrationRow[];
  fetchError: string | null;
  saleCurrency?: string;
  expectedGuests?: AdminExpectedGuestsSummary | null;
};

/** Who has asked to bid in this sale, with approval, paddles and in-room check-in. */
export function SaleRegistrationsTab({
  saleId,
  sale,
  liveish,
  rows,
  fetchError,
  saleCurrency = "GBP",
  expectedGuests = null,
}: Props) {
  const saleroom = isSaleroomDeliveryMode(sale.deliveryMode);
  const webBidding = saleModeAllowsBidding(sale.deliveryMode);
  const [filter, setFilter] = useState<SaleRegistrationsFilter>("all");
  const [source, setSource] = useState<SaleRegistrationsSource>("all");
  const [search, setSearch] = useState("");
  const { actionsFor, dialogs } = useSaleRegistrationActions({
    saleId,
    saleroom,
    hybrid: sale.deliveryMode === "hybrid",
    currency: saleCurrency,
  });

  const filtered = useMemo(
    () =>
      filterSaleRegistrations(
        filterSaleRegistrationsBySource(rows, source, { searching: search.trim() !== "" }),
        filter,
      ).filter((row) => matchesSaleRegistrationSearch(row, search)),
    [rows, filter, source, search],
  );

  const columns = useMemo<DataColumn<AdminSaleRegistrationRow>[]>(
    () => [
      {
        id: "bidder",
        header: "Bidder",
        mobile: "title",
        sortable: true,
        sortValue: (row) => registrationBidderLabel(row).toLowerCase(),
        cell: (row) => (
          <PersonCell
            name={registrationBidderLabel(row)}
            secondary={row.userName && row.userEmail ? row.userEmail : null}
            href={`/admin/clients/${encodeURIComponent(row.userId)}`}
            Link={NextLink}
          />
        ),
      },
      {
        id: "entity",
        header: "Buying as",
        width: "200px",
        hideBelow: "lg",
        mobile: "hidden",
        // The bidder's own name is already in the first column; only a company is new here.
        cell: (row) =>
          row.buyerLegalEntityDisplayName &&
          row.buyerLegalEntityDisplayName !== registrationBidderLabel(row)
            ? row.buyerLegalEntityDisplayName
            : "Themselves",
      },
      {
        id: "status",
        header: "Status",
        width: "128px",
        mobile: "badge",
        truncate: false,
        cell: (row) => {
          const status = staffStatus("registration", row.status);
          return <StatusBadge tone={status.tone}>{status.label}</StatusBadge>;
        },
      },
      {
        id: "source",
        header: "Source",
        width: "112px",
        hideBelow: "md",
        mobile: "hidden",
        sortable: true,
        sortValue: (row) => REGISTRATION_SOURCE_LABEL[row.origin],
        cell: (row) => REGISTRATION_SOURCE_LABEL[row.origin],
      },
      ...(saleroom
        ? [
            {
              id: "check-in",
              header: "At the door",
              width: "160px",
              hideBelow: "md",
              mobile: "meta",
              truncate: false,
              cell: (row: AdminSaleRegistrationRow) => {
                const status = registrationCheckInStatus(row);
                return status ? <StatusBadge tone={status.tone}>{status.label}</StatusBadge> : null;
              },
            } satisfies DataColumn<AdminSaleRegistrationRow>,
          ]
        : []),
      {
        id: "paddle",
        header: "Paddle",
        numeric: true,
        width: "96px",
        sortable: true,
        sortValue: (row) => row.paddleNumber,
        mobile: "meta",
        cell: (row) => row.paddleNumber,
      },
      {
        id: "limit",
        header: "Bid limit",
        numeric: true,
        width: "128px",
        hideBelow: "xl",
        mobile: "hidden",
        sortable: true,
        sortValue: (row) => decimalToMinorUnits(row.bidLimit),
        cell: (row) => (
          <StaffMoney minor={decimalToMinorUnits(row.bidLimit)} currency={saleCurrency} />
        ),
      },
      {
        // On a phone the limit needs its name beside the amount.
        id: "limit-phone",
        header: "Bid limit",
        phoneOnly: true,
        mobile: "meta",
        cell: (row) => {
          const minor = decimalToMinorUnits(row.bidLimit);
          return minor == null ? null : `Limit ${formatStaffMoney(minor, saleCurrency)}`;
        },
      },
      {
        id: "requested",
        header: "Requested",
        width: "128px",
        sortable: true,
        defaultSortDirection: "desc",
        sortValue: (row) => new Date(row.requestedAt).getTime(),
        mobile: "hidden",
        cell: (row) => <StaffDate value={row.requestedAt} />,
      },
      rowActionsColumn<AdminSaleRegistrationRow>({
        actions: actionsFor,
        label: (row) => `Actions for ${registrationBidderLabel(row)}`,
        Link: NextLink,
      }),
    ],
    [actionsFor, saleCurrency, saleroom],
  );

  if (!liveish) {
    return (
      <Section title="Registrations">
        <EmptyState
          headingLevel="h3"
          title="Registrations open with the sale"
          description="Bidders can ask to register once the sale is scheduled. Their requests appear here for approval."
        />
      </Section>
    );
  }

  const filtering = search.trim() !== "" || filter !== "all" || source !== "all";
  const onlineBiddersOnly = source === "automatic" && filter === "all" && search.trim() === "";

  return (
    <div className="flex flex-col gap-6">
      {fetchError ? (
        <Section title="Registrations">
          <ErrorState
            headingLevel="h3"
            title="Registrations could not be loaded"
            description={fetchError}
          />
        </Section>
      ) : (
        <RelatedRecordsSection
          id="registrations"
          density="comfortable"
          title="Registrations"
          description={
            saleroom
              ? "Approve requests and give in-room bidders their paddle at check-in."
              : "Approve or reject requests to bid before and during the sale."
          }
          action={
            <CsvExportMenu
              noun="registrations"
              shown={filtered.length}
              total={rows.length}
              onExport={(scope) =>
                downloadSaleRegistrationsCsv(scope === "shown" ? filtered : rows, sale.title)
              }
            />
          }
          label="Sale registrations"
          columns={columns}
          data={filtered}
          getRowId={(row) => row.id}
          rowHref={(row) => `/admin/clients/${encodeURIComponent(row.userId)}`}
          defaultSort={{ columnId: "requested", direction: "desc" }}
          toolbar={
            <DataTableToolbar
              search={
                <TableSearch
                  live
                  label="Search registrations"
                  placeholder="Name, email or paddle"
                  value={search}
                  onSearch={setSearch}
                />
              }
              filters={
                <>
                  <SegmentedControl<SaleRegistrationsSource>
                    label="Registration source"
                    value={source}
                    onValueChange={setSource}
                    options={saleRegistrationsSourceFilters(webBidding)}
                  />
                  <SegmentedControl<SaleRegistrationsFilter>
                    label="Registration status"
                    value={filter}
                    onValueChange={setFilter}
                    options={saleRegistrationsFilters(saleroom)}
                  />
                </>
              }
            />
          }
          empty={
            onlineBiddersOnly
              ? ONLINE_BIDDERS_EMPTY
              : filtering
                ? {
                    title: "No registrations match",
                    description: "Try a different search or status.",
                  }
                : {
                    title: "No registrations yet",
                    description: saleroom
                      ? "Requests to bid appear here for approval. Use in-room check-in below for walk-ins."
                      : "Buyers who ask to bid on this sale appear here for approval.",
                  }
          }
        />
      )}

      {expectedGuests?.eventSlug && expectedGuests.items.length > 0 ? (
        <ExpectedGuestsPanel
          saleId={saleId}
          deliveryMode={sale.deliveryMode}
          eventSlug={expectedGuests.eventSlug}
          eventTitle={expectedGuests.eventTitle ?? expectedGuests.eventSlug}
          segmentOptions={expectedGuests.segmentOptions}
          items={expectedGuests.items}
        />
      ) : null}

      {saleroom ? (
        <SaleroomCheckInPanel
          saleId={saleId}
          saleCurrency={saleCurrency}
          deliveryMode={sale.deliveryMode}
        />
      ) : null}

      {dialogs}
    </div>
  );
}
