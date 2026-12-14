"use client";

import { PayoutFailureReason } from "@/components/admin/payouts/payout-failure-reason";
import { PayoutNeedsAttentionBadge } from "@/components/admin/payouts/payout-needs-attention-badge";
import {
  SendNowButton,
  SendNowClosedNotice,
  useSendNowState,
} from "@/components/admin/payouts/payout-send-now";
import { PayoutSalesPanel } from "@/components/admin/seller-proceeds/payout-sales-panel";
import type { SendNowPreview } from "@/lib/admin/finance/payout-send-now";
import type { PayoutsStaffRow } from "@/lib/admin/finance/payouts-staff-list.vm";
import type { PayoutSalesDto } from "@/lib/data/http/admin-seller-proceeds.shared";
import {
  CellLink,
  DetailPanel,
  Notice,
  type OverflowAction,
  OverflowMenu,
  type PanelQueue,
  StaffButton,
  StaffDate,
  StatusBadge,
} from "@auction/staff-ui";
import Link from "next/link";

/**
 * A payout beside the list, as a work queue: period and status, its place in the list ("3 of 12")
 * with J and K to step, a meta line (seller, paid on) and the same `…` menu as the row (with
 * "Open seller", another record, which is also the link on the seller in the body), then the money breakdown and anything Stripe or the
 * statement reported. The next money step sits in the footer; each opens the row's confirm dialog.
 */
export function PayoutQuickView({
  row,
  canProcess,
  canReverse,
  onOpenChange,
  queue,
  onMarkPaid,
  onAdjust,
  onRetryTransfer,
  onAdoptBlocked,
  onReleaseBlocked,
  onReverse,
  moneyActions = [],
  loadSales,
  initialSales,
  loadSendNow,
  onSendNow,
}: {
  row: PayoutsStaffRow | null;
  canProcess: boolean;
  canReverse: boolean;
  /** Closing the panel (Esc, the close button, a click outside); Back closes it too. */
  onOpenChange: (open: boolean) => void;
  /** Its place in the list ("3 of 12") and J/K stepping; none when the payout is not listed. */
  queue?: PanelQueue | undefined;
  onMarkPaid: (row: PayoutsStaffRow) => void;
  onAdjust: (row: PayoutsStaffRow) => void;
  onRetryTransfer: (row: PayoutsStaffRow) => void;
  onAdoptBlocked: (row: PayoutsStaffRow) => void;
  onReleaseBlocked: (row: PayoutsStaffRow) => void;
  onReverse: (row: PayoutsStaffRow) => void;
  /** The row menu's money actions, for the panel's `…`. */
  moneyActions?: readonly OverflowAction[];
  /** Reads the payout's sale lines; when given, the panel shows each sale and the held ones. */
  loadSales?: (payoutId: string) => Promise<PayoutSalesDto | null>;
  /** For the review route: the sale lines already loaded. */
  initialSales?: PayoutSalesDto;
  /** Reads whether a scheduled payout can be sent now; without it the panel has no Send now. */
  loadSendNow?: (payoutId: string) => Promise<SendNowPreview | null>;
  /** Opens the Send now confirm dialog for the payout, with where its money goes. */
  onSendNow?: (row: PayoutsStaffRow, preview: Extract<SendNowPreview, { eligible: true }>) => void;
}) {
  const bySale = Boolean(loadSales || initialSales);
  const sellerHref = row ? `/admin/legal-entities/${encodeURIComponent(row.legalEntityId)}` : "";
  const sendNow = useSendNowState(row, loadSendNow, canProcess && Boolean(onSendNow));
  const showFooter =
    row !== null &&
    ((canProcess &&
      (row.canMarkPaid || row.canAdjust || row.canRetryTransfer || row.canResolveBlocked)) ||
      (canReverse && row.canReverse));
  return (
    <DetailPanel
      open={row !== null}
      onOpenChange={onOpenChange}
      // A payout has no page of its own yet; when it has, `fullPage` gives "Open full page".
      {...(queue ? { queue } : {})}
      title={row ? `Payout for ${row.period}` : "Payout"}
      status={
        row ? (
          <span className="inline-flex flex-wrap items-center gap-1">
            <StatusBadge
              tone={row.statusPresentation.tone}
              live={row.statusPresentation.live ?? false}
            >
              {row.statusPresentation.label}
            </StatusBadge>
            <PayoutNeedsAttentionBadge row={row} />
          </span>
        ) : null
      }
      summary={
        row
          ? [
              // With sale lines the money is broken down below, from the payout's stored totals.
              ...(bySale
                ? []
                : [
                    { label: "Gross", value: row.gross, numeric: true },
                    { label: "Platform fee", value: row.platformFee, numeric: true },
                    { label: "Stripe fee", value: row.stripeFee, numeric: true },
                    { label: "Net", value: row.net, numeric: true },
                  ]),
              {
                label: "Seller",
                value: (
                  <CellLink href={sellerHref} Link={Link}>
                    {row.seller}
                  </CellLink>
                ),
              },
              {
                label: "Stripe transfer",
                value: row.stripeTransferId,
                ...(row.stripeTransferId ? { copyValue: row.stripeTransferId } : {}),
              },
              {
                label: "Paid",
                value: row.paidAt ? <StaffDate value={row.paidAt} withTime /> : null,
              },
              { label: "Created", value: <StaffDate value={row.createdAt} withTime /> },
              { label: "Reference", value: row.reference, copyValue: row.reference },
              { label: "Payout ID", value: row.id, copyValue: row.id },
            ]
          : []
      }
      meta={
        row
          ? [
              { label: "Seller", value: row.seller },
              ...(row.paidAt ? [{ label: "Paid", value: <StaffDate value={row.paidAt} /> }] : []),
            ]
          : []
      }
      overflow={
        row ? (
          <OverflowMenu
            size="icon-sm"
            label={`More actions for the payout to ${row.seller}`}
            Link={Link}
            actions={[{ id: "seller", label: "Open seller", href: sellerHref }, ...moneyActions]}
          />
        ) : null
      }
      footer={
        row && showFooter ? (
          <>
            {canReverse && row.canReverse ? (
              <StaffButton variant="danger-secondary" onClick={() => onReverse(row)}>
                Reverse {row.net}
              </StaffButton>
            ) : null}
            {canProcess && row.canAdjust ? (
              <StaffButton variant="secondary" onClick={() => onAdjust(row)}>
                Add adjustment
              </StaffButton>
            ) : null}
            {canProcess && row.canResolveBlocked ? (
              <>
                <StaffButton variant="secondary" onClick={() => onReleaseBlocked(row)}>
                  Release for retry
                </StaffButton>
                <StaffButton variant="primary" onClick={() => onAdoptBlocked(row)}>
                  Adopt Stripe transfer
                </StaffButton>
              </>
            ) : null}
            {canProcess && row.canRetryTransfer ? (
              <StaffButton variant="primary" onClick={() => onRetryTransfer(row)}>
                Retry unsent
              </StaffButton>
            ) : null}
            {sendNow ? (
              <SendNowButton
                state={sendNow}
                primary
                onSend={(preview) => onSendNow?.(row, preview)}
              />
            ) : null}
            {canProcess && row.canMarkPaid ? (
              <StaffButton
                variant={
                  sendNow?.status === "ready" && sendNow.preview.eligible ? "secondary" : "primary"
                }
                onClick={() => onMarkPaid(row)}
              >
                Mark {row.net} paid
              </StaffButton>
            ) : null}
          </>
        ) : null
      }
    >
      {row ? (
        <>
          {row.failureReason ? (
            <Notice
              tone="danger"
              title={
                row.status === "transfer_blocked"
                  ? "Stripe already holds a transfer for this payout"
                  : row.failureReason.includes("partial_send")
                    ? "Part of this payout was not sent"
                    : "The Stripe transfer failed"
              }
              className="mb-4"
            >
              <PayoutFailureReason reason={row.failureReason} />
            </Notice>
          ) : null}
          {row.status === "transfer_blocked" ? (
            <Notice
              tone="danger"
              title="This payout needs review before any money moves"
              className="mb-4"
            >
              No transfer will be sent. Check the transfers in Stripe, then adopt the one that pays
              this seller or release the payout for a retry. See the runbook "Payout transfer
              blocked".
            </Notice>
          ) : null}
          {row.needsAttention ? (
            <Notice tone="warning" title="Outcome unknown" className="mb-4">
              We couldn&apos;t confirm one transfer with Stripe. We&apos;re checking every few
              minutes; don&apos;t pay this another way until it&apos;s settled.
              {row.needsAttentionSince
                ? ` It has been unknown since ${row.needsAttentionSince}.`
                : ""}{" "}
              No further transfer is made for that lot until Stripe confirms it. It cannot be
              retried.
            </Notice>
          ) : null}
          {row.status === "clawback_pending" ? (
            <Notice tone="danger" title="Funds need to be recovered" className="mb-4">
              This payout has a negative net amount. Recover the funds by reversal, offset or direct
              repayment before closing it.
            </Notice>
          ) : null}
          {row.status === "transfer_blocked" ? (
            <Notice tone="danger" title="Blocked, needs review" className="mb-4">
              Stripe already holds a transfer for this payout that does not match it exactly, so no
              transfer was sent. Compare the payout with the transfers in Stripe before doing
              anything else; it will not be retried automatically.
            </Notice>
          ) : null}
          <SendNowClosedNotice state={sendNow} />
          {row.statementError ? (
            <Notice tone="warning" title="The statement PDF is unavailable" className="mb-4">
              {row.statementError}
            </Notice>
          ) : null}
          {bySale ? (
            <PayoutSalesPanel
              payoutId={row.id}
              loadSales={loadSales ?? (async () => initialSales ?? null)}
              {...(initialSales ? { initial: initialSales } : {})}
            />
          ) : null}
        </>
      ) : null}
    </DetailPanel>
  );
}
