"use client";

import { AdminBreadcrumbs } from "@/components/admin-breadcrumbs";
import { GrantSaleAuthorityDialog } from "@/components/clients/grant-sale-authority-dialog.client";
import {
  bidClientHref,
  clientFigures,
  clientOrdersHref,
  enquiryHref,
  enquirySubject,
} from "@/server/domain/client-record.vm";
import { ownedArtworkOptions, partyKindLabel } from "@/server/domain/lookup-options.vm";
import { orderNumber } from "@/server/domain/order-list.vm";
import { payoutSourceLabel } from "@/server/domain/payout-list.vm";
import { requestedEditionsLabel } from "@/server/domain/sale-authority.vm";
import { presentStatus } from "@/server/domain/staff-status";
import type { AdminClientDetail } from "@auction/shop-contracts";
import {
  type DataColumn,
  DetailPage,
  MappedStatusBadge,
  MetaItem,
  type OverflowAction,
  OverflowMenu,
  PrimaryCell,
  RelatedRecordsSection,
  StaffButton,
  StaffDate,
  type StaffLinkComponent,
  StaffMoney,
  StatGrid,
  StatusBadge,
  toast,
} from "@auction/staff-ui";
import { Copy, ExternalLink, Mail, ShieldCheck } from "@auction/staff-ui/icons";
import Link from "next/link";
import type * as React from "react";
import { useMemo, useState } from "react";

const NextLink: StaffLinkComponent = Link;

type Order = NonNullable<AdminClientDetail["orders"]>[number];
type Edition = AdminClientDetail["editions"][number];
type Limit = AdminClientDetail["saleAuthority"][number];
type Request = AdminClientDetail["requests"][number];
type Enquiry = NonNullable<AdminClientDetail["enquiries"]>[number];
type Payout = AdminClientDetail["payouts"][number];

const presentOrder = presentStatus("order");
const presentEdition = presentStatus("edition");
const presentCustody = presentStatus("custody");
const presentRequest = presentStatus("saleRequest");
const presentEnquiry = presentStatus("enquiry");
const presentPayout = presentStatus("payout");

function copy(value: string, noun: string) {
  void navigator.clipboard
    ?.writeText(value)
    .then(() => toast.success(`${noun} copied`))
    .catch(() => toast.error(`Could not copy the ${noun.toLowerCase()}`));
}

/**
 * A client's page on the staff record template: who they are in the header (their kind and
 * whether they have a LAX login as badges, email and joined date as facts), granting sale
 * authority as the one primary action, four figures said once, then their Shop and lax art
 * records as related sections: orders, editions owned, sale limits, sale limit requests, their
 * agreements as a consignor, enquiries and payouts. Their bidding stays in Bid admin, linked from the header.
 */
export function ClientRecordPage({
  detail,
  canGrant,
  bidPublicUrl,
  agreements = null,
}: {
  detail: AdminClientDetail;
  canGrant: boolean;
  bidPublicUrl: string | undefined;
  /** Their agreements as a consignor, streamed in by the page; null for people who cannot read them. */
  agreements?: React.ReactNode;
}) {
  const [granting, setGranting] = useState(false);
  const { party } = detail;
  const email = party.email ?? null;
  const bid = bidClientHref(bidPublicUrl, email);
  const kind = partyKindLabel(party.kind);
  const owned = useMemo(() => ownedArtworkOptions(detail.editions), [detail.editions]);

  const overflow: OverflowAction[] = [
    {
      id: "copy-id",
      label: "Copy client ID",
      icon: Copy,
      onSelect: () => copy(party.partyId, "Client ID"),
    },
    ...(email
      ? [
          {
            id: "copy-email",
            label: "Copy email",
            icon: Mail,
            onSelect: () => copy(email, "Email"),
          },
        ]
      : []),
  ];

  // Every related row opens its record: the row is a link to the same page as its title.
  const orderHref = (row: Order) => `/orders/${row.orderId}`;
  const artworkHref = (row: { artworkId: string }) => `/artworks/${row.artworkId}`;
  const requestHref = (row: Request) => `/requests?view=all&request=${row.requestId}`;
  const payoutHref = (row: Payout) => `/payouts?payout=${row.payoutId}`;

  const orderColumns: DataColumn<Order>[] = [
    {
      id: "order",
      header: "Order",
      mobile: "title",
      cell: (row) => (
        <PrimaryCell
          href={orderHref(row)}
          Link={NextLink}
          secondary={row.lineCount === 1 ? "1 item" : `${row.lineCount} items`}
        >
          {orderNumber(row.orderId, row.reference)}
        </PrimaryCell>
      ),
    },
    {
      id: "status",
      header: "Status",
      width: "168px",
      mobile: "badge",
      truncate: false,
      cell: (row) => <MappedStatusBadge status={row.status} present={presentOrder} />,
    },
    {
      id: "total",
      header: "Total",
      width: "128px",
      numeric: true,
      mobile: "meta",
      cell: (row) => <StaffMoney minor={row.totalPence} />,
    },
    {
      id: "placed",
      header: "Placed",
      width: "184px",
      mobile: "meta",
      truncate: false,
      cell: (row) => <StaffDate value={row.createdAt} withTime />,
    },
  ];

  const editionColumns: DataColumn<Edition>[] = [
    {
      id: "artwork",
      header: "Artwork",
      mobile: "title",
      cell: (row) => (
        <PrimaryCell href={artworkHref(row)} Link={NextLink} secondary={row.printLabel}>
          {row.artworkTitle}
        </PrimaryCell>
      ),
    },
    {
      id: "listing",
      header: "For sale",
      width: "152px",
      mobile: "badge",
      truncate: false,
      cell: (row) => <MappedStatusBadge status={row.listingStatus} present={presentEdition} />,
    },
    {
      id: "custody",
      header: "Where it is",
      width: "184px",
      mobile: "meta",
      truncate: false,
      cell: (row) => <MappedStatusBadge status={row.custodyStatus} present={presentCustody} />,
    },
  ];

  const limitColumns: DataColumn<Limit>[] = [
    {
      id: "artwork",
      header: "Artwork",
      mobile: "title",
      cell: (row) => (
        <PrimaryCell href={artworkHref(row)} Link={NextLink}>
          {row.artworkTitle}
        </PrimaryCell>
      ),
    },
    {
      id: "listed",
      header: "Listed for sale",
      width: "144px",
      numeric: true,
      mobile: "meta",
      cell: (row) => `${row.authorisedCount} listed`,
    },
    {
      id: "committed",
      header: "Reserved or sold",
      width: "152px",
      numeric: true,
      mobile: "meta",
      cell: (row) => `${row.committedCount} reserved or sold`,
    },
    {
      id: "granted",
      header: "Last granted",
      width: "136px",
      mobile: "meta",
      truncate: false,
      cell: (row) => (row.lastGrantAt ? <StaffDate value={row.lastGrantAt} /> : null),
    },
  ];

  const requestColumns: DataColumn<Request>[] = [
    {
      id: "artwork",
      header: "Artwork",
      mobile: "title",
      cell: (row) => (
        <PrimaryCell
          href={requestHref(row)}
          Link={NextLink}
          secondary={requestedEditionsLabel(row.requestedCount)}
        >
          {row.artworkTitle}
        </PrimaryCell>
      ),
    },
    {
      id: "status",
      header: "Status",
      width: "168px",
      mobile: "badge",
      truncate: false,
      cell: (row) => <MappedStatusBadge status={row.status} present={presentRequest} />,
    },
    {
      id: "sent",
      header: "Sent",
      width: "136px",
      mobile: "meta",
      truncate: false,
      cell: (row) => <StaffDate value={row.createdAt} />,
    },
  ];

  const enquiryColumns: DataColumn<Enquiry>[] = [
    {
      id: "about",
      header: "About",
      mobile: "title",
      cell: (row) => (
        <PrimaryCell
          href={enquiryHref(row)}
          Link={NextLink}
          secondary={row.kind === "artwork" ? "Artwork enquiry" : null}
        >
          {enquirySubject(row)}
        </PrimaryCell>
      ),
    },
    {
      id: "status",
      header: "Status",
      width: "136px",
      mobile: "badge",
      truncate: false,
      cell: (row) => <MappedStatusBadge status={row.status} present={presentEnquiry} />,
    },
    {
      id: "sent",
      header: "Sent",
      width: "184px",
      mobile: "meta",
      truncate: false,
      cell: (row) => <StaffDate value={row.createdAt} withTime />,
    },
  ];

  const payoutColumns: DataColumn<Payout>[] = [
    {
      id: "source",
      header: "For",
      mobile: "title",
      cell: (row) => (
        <PrimaryCell href={payoutHref(row)} Link={NextLink}>
          {payoutSourceLabel(row.source)}
        </PrimaryCell>
      ),
    },
    {
      id: "status",
      header: "Status",
      width: "200px",
      mobile: "badge",
      truncate: false,
      cell: (row) => <MappedStatusBadge status={row.status} present={presentPayout} />,
    },
    {
      id: "amount",
      header: "Amount",
      width: "128px",
      numeric: true,
      mobile: "meta",
      cell: (row) => <StaffMoney minor={row.netPence} />,
    },
    {
      id: "due",
      header: "Due",
      width: "136px",
      mobile: "meta",
      truncate: false,
      cell: (row) => <StaffDate value={row.payoutDueAt} />,
    },
  ];

  const ordersAll = clientOrdersHref(email);

  return (
    <>
      <DetailPage
        breadcrumbs={
          <AdminBreadcrumbs
            list={{ label: "Clients", href: "/clients" }}
            current={party.displayName}
          />
        }
        title={party.displayName}
        status={
          <>
            <StatusBadge tone="neutral">{kind}</StatusBadge>
            {party.identitySubjectId ? null : (
              <StatusBadge tone="warning">No lax login</StatusBadge>
            )}
          </>
        }
        meta={
          <>
            {email ? <MetaItem label="Email">{email}</MetaItem> : null}
            <MetaItem label="Joined">
              <StaffDate value={party.createdAt} className="text-staff-fg" />
            </MetaItem>
          </>
        }
        primaryAction={
          canGrant ? (
            <StaffButton
              variant="primary"
              icon={<ShieldCheck aria-hidden />}
              onClick={() => setGranting(true)}
            >
              Grant sale authority
            </StaffButton>
          ) : null
        }
        secondaryActions={
          bid ? (
            <StaffButton asChild variant="secondary" icon={<ExternalLink aria-hidden />}>
              <a href={bid}>Bidding in Bid admin</a>
            </StaffButton>
          ) : null
        }
        overflow={
          <OverflowMenu label={`More actions for ${party.displayName}`} actions={overflow} />
        }
      >
        <div className="flex flex-col gap-6">
          <StatGrid label={`${party.displayName} at a glance`} items={clientFigures(detail)} />
          <RelatedRecordsSection<Order>
            id="orders"
            title="Orders"
            columns={orderColumns}
            data={detail.orders ?? []}
            getRowId={(row) => row.orderId}
            defaultSort={{ columnId: "placed", direction: "desc" }}
            density="comfortable"
            rowHref={orderHref}
            viewAll={
              ordersAll && detail.orderCount !== undefined
                ? { href: ordersAll, total: detail.orderCount, Link: NextLink }
                : null
            }
            empty={{
              title: "No orders yet",
              description: "Orders they place in the Shop are listed here, newest first.",
            }}
          />
          <RelatedRecordsSection<Edition>
            id="editions"
            title="Editions owned"
            columns={editionColumns}
            data={detail.editions}
            getRowId={(row) => row.editionId}
            defaultSort={{ columnId: "artwork", direction: "asc" }}
            density="comfortable"
            rowHref={artworkHref}
            empty={{
              title: "No editions owned",
              description: "Editions they buy or are given are listed here.",
            }}
          />
          <RelatedRecordsSection<Limit>
            id="sale-limits"
            title="Sale limits"
            description="How many of their editions of each artwork they may sell through lax."
            columns={limitColumns}
            data={detail.saleAuthority}
            getRowId={(row) => row.artworkId}
            defaultSort={{ columnId: "artwork", direction: "asc" }}
            rowHref={artworkHref}
            empty={{
              title: "No sale limits",
              description: canGrant
                ? "Grant sale authority to let them sell editions they own."
                : "Sale limits appear here once they are granted.",
            }}
          />
          <RelatedRecordsSection<Request>
            id="sale-requests"
            title="Sale limit requests"
            columns={requestColumns}
            data={detail.requests}
            getRowId={(row) => row.requestId}
            defaultSort={{ columnId: "sent", direction: "desc" }}
            density="comfortable"
            rowHref={requestHref}
            empty={{
              title: "No requests",
              description: "Requests they send from lax account to sell more editions appear here.",
            }}
          />
          {agreements}
          <RelatedRecordsSection<Enquiry>
            id="enquiries"
            title="Enquiries"
            columns={enquiryColumns}
            data={detail.enquiries ?? []}
            getRowId={(row) => `${row.kind}:${row.enquiryId}`}
            defaultSort={{ columnId: "sent", direction: "desc" }}
            density="comfortable"
            rowHref={enquiryHref}
            empty={{
              title: "No enquiries",
              description: "Enquiries they send from the Shop or lax art appear here.",
            }}
          />
          <RelatedRecordsSection<Payout>
            id="payouts"
            title="Payouts"
            columns={payoutColumns}
            data={detail.payouts}
            getRowId={(row) => row.payoutId}
            defaultSort={{ columnId: "due", direction: "desc" }}
            rowHref={payoutHref}
            empty={{
              title: "No payouts",
              description: "Money owed to them after one of their editions sells appears here.",
            }}
          />
        </div>
      </DetailPage>
      {granting ? (
        <GrantSaleAuthorityDialog
          open
          onOpenChange={setGranting}
          client={{ id: party.partyId, label: party.displayName, description: email ?? kind }}
          ownedArtworks={owned}
        />
      ) : null}
    </>
  );
}
