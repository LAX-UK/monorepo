"use client";

import {
  BANK_REFUNDS_PATH,
  BANK_REFUND_COPY,
  bankRefundStatus,
  bankRefundTimeline,
  destinationLabel,
  formatSourceDay,
} from "@/lib/admin/finance/bank-refunds.vm";
import {
  DetailPage,
  KeyValueList,
  MetaItem,
  Section,
  StaffBreadcrumbs,
  StaffDate,
  type StaffLinkComponent,
  StatusBadge,
  Timeline,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { DirectBankRefundDetailDto } from "@auction/validators";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

/**
 * One bank refund on the staff record template: the amount and where it goes (sort code and last
 * four digits only), who asked and who approved, and the audit trail, refusals included. Acting on
 * it (approve, record, withdraw) is done from the list, in the same dialogs.
 */
export function BankRefundRecord({ refund }: { refund: DirectBankRefundDetailDto }) {
  const status = bankRefundStatus(refund.status);
  return (
    <DetailPage
      breadcrumbs={
        <StaffBreadcrumbs
          Link={NextLink}
          items={[
            { label: "Bank refunds", href: BANK_REFUNDS_PATH },
            { label: refund.creditNoteReference },
          ]}
        />
      }
      title={`${formatStaffMoney(refund.amountPence)} to ${destinationLabel(refund.destination)}`}
      status={<StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
      meta={
        <>
          <MetaItem label="Credit note">{refund.creditNoteReference}</MetaItem>
          <MetaItem label="Asked">
            <StaffDate value={refund.requestedAt} withTime className="text-staff-fg" />
          </MetaItem>
        </>
      }
      access="read-only"
      resource="Bank refunds"
    >
      <Section title="Refund">
        <div className="rounded-staff-lg border border-staff-line px-3 py-1">
          <KeyValueList
            items={[
              { label: "Amount", value: formatStaffMoney(refund.amountPence), numeric: true },
              { label: "Refund to", value: destinationLabel(refund.destination) },
              { label: "Asked by", value: refund.requestedBy.name },
              {
                label: BANK_REFUND_COPY.recordedByLabel,
                value: `${refund.sourceRecordedBy.name}, ${formatSourceDay(refund.sourceRecordedAt)}`,
              },
              { label: "Approved by", value: refund.approvedBy?.name ?? "Not yet" },
              ...(refund.withdrawnBy
                ? [{ label: "Withdrawn by", value: refund.withdrawnBy.name }]
                : []),
              { label: "Reason", value: refund.reason },
              ...(refund.paidOn ? [{ label: "Paid on", value: refund.paidOn }] : []),
              ...(refund.books ? [{ label: "Books", value: refund.books.message }] : []),
            ]}
          />
        </div>
      </Section>
      <Section title="History">
        <Timeline label="Bank refund history" events={bankRefundTimeline(refund)} />
      </Section>
    </DetailPage>
  );
}
