"use client";

import { MarkPayoutPaidDialog } from "@/components/payouts/mark-payout-paid-dialog.client";
import {
  PayoutRefundsSection,
  usePayoutRefunds,
} from "@/components/payouts/payout-refunds-section.client";
import { RefundReviewDialog } from "@/components/payouts/refund-review-dialog.client";
import { filterChip, knownFacts } from "@/components/use-work-list.client";
import { useWorkQueue } from "@/components/use-work-queue.client";
import {
  type PayoutRow,
  canReviewRefund,
  holdsText,
  markPaidAvailability,
  panelFigures,
  payoutReference,
  payoutSourceLabel,
  presentPayoutStatus,
} from "@/server/domain/payout-list.vm";
import { refundsToReview } from "@/server/domain/payout-refund-review.vm";
import { payoutsList } from "@/server/domain/sales-lists.vm";
import type { WorkListState } from "@/server/domain/work-list.vm";
import { ADMIN_PAYOUT_SOURCES, type AdminPayoutList } from "@auction/shop-contracts";
import {
  type DataColumn,
  DetailPanel,
  FilterSheet,
  ListPage,
  MappedStatusBadge,
  type OverflowAction,
  PersonCell,
  StaffButton,
  StaffDate,
  StaffMoney,
  StatusBadge,
  formatStaffDate,
  formatStaffDateTime,
  formatStaffMoney,
  toast,
} from "@auction/staff-ui";
import { Banknote, ClipboardCheck, Copy, PanelRight } from "@auction/staff-ui/icons";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

type PayoutState = WorkListState<"source">;

function copyReference(payout: PayoutRow) {
  void navigator.clipboard
    ?.writeText(payout.payoutId)
    .then(() => toast.success("Payout reference copied"));
}

/** Mark paid, as the row menu and the panel offer it: available, or disabled with its reason. */
function markPaidAction(
  payout: PayoutRow,
  canMarkPaid: boolean,
  onPay: () => void,
): OverflowAction | null {
  const availability = markPaidAvailability(payout, { canMarkPaid });
  if (availability.kind === "hidden") return null;
  return {
    id: "mark-paid",
    label: `Mark ${formatStaffMoney(payout.netPence)} paid…`,
    icon: Banknote,
    ...(availability.kind === "blocked"
      ? { disabledReason: availability.reason }
      : { onSelect: onPay }),
  };
}

/** Review refund…, as the row menu offers it, for a payout with a refund waiting for review. */
function reviewAction(
  payout: PayoutRow,
  canMarkPaid: boolean,
  onReview: () => void,
): OverflowAction | null {
  if (!canReviewRefund(payout, { canMarkPaid })) return null;
  return { id: "review-refund", label: "Review refund…", icon: ClipboardCheck, onSelect: onReview };
}

/**
 * Payouts on the staff list template: a view per status with counts, search by payee or
 * reference, a source filter, the due date as the server sort, and a record panel linked from
 * the URL (`?payout=`). Marking paid always passes through the kit confirm that names the payee,
 * the amount and the reference.
 */
export function PayoutList({
  state,
  page,
  canMarkPaid,
  loadFailed = false,
}: {
  state: PayoutState;
  page: AdminPayoutList;
  canMarkPaid: boolean;
  loadFailed?: boolean;
}) {
  const list = useWorkQueue({
    list: payoutsList,
    state,
    page,
    noun: { one: "payout", other: "payouts" },
    search: { label: "Search payouts", placeholder: "Search by payee or payout reference" },
    ids: page.items.map((row) => row.payoutId),
    queueNoun: "payout",
  });
  const [payingId, setPayingId] = useState<string | null>(null);
  // The order page's "Review refund" link opens the payout with the dialog (`?review=1`).
  const reviewFromLink = useSearchParams().get("review") === "1" ? list.panel.openId : null;
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  // A reviewed refund's "View review": the read-only dialog, and the button to give focus back to.
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewTrigger = useRef<HTMLElement | null>(null);
  const openedFromLink = useRef<string | null>(null);
  // The dialog opens a moment after the panel, so it stacks on top of it: two modals opened in
  // the same render leave the later one behind the first one's focus trap.
  useEffect(() => {
    if (!reviewFromLink || openedFromLink.current === reviewFromLink) return;
    openedFromLink.current = reviewFromLink;
    const timer = setTimeout(() => setReviewingId(reviewFromLink), 0);
    return () => clearTimeout(timer);
  }, [reviewFromLink]);
  const opened = page.items.find((item) => item.payoutId === list.panel.openId) ?? null;
  const toReviewOpened = opened ? canReviewRefund(opened, { canMarkPaid }) : false;
  // A refund LAX paid in full (delivery, goodwill) leaves no hold and nothing off the artist, so
  // the row cannot say there is one: every open panel of an order-line payout reads its refunds,
  // and shows the list when the row suggests refunds (while it loads) or the read found some.
  // Third-party and original sales have no order line, so no refunds and nothing to read.
  const refunds = usePayoutRefunds(
    opened?.payoutId ?? null,
    opened !== null && opened.source === "order_line",
  );
  const showRefunds = Boolean(
    opened &&
      opened.source === "order_line" &&
      (opened.holds?.length ||
        (opened.refundedPence ?? 0) > 0 ||
        (refunds.loaded.status === "ready" && refunds.loaded.review.adjustments.length > 0)),
  );
  const proposedArtistPence =
    refunds.loaded.status === "ready"
      ? refundsToReview(refunds.loaded.review).reduce(
          (sum, adjustment) => sum + (adjustment.defaultSplit?.artistPence ?? 0),
          0,
        )
      : 0;
  const figures = opened
    ? panelFigures(opened, proposedArtistPence, toReviewOpened || (opened.refundsToReview ?? 0) > 0)
    : null;
  const paying = page.items.find((item) => item.payoutId === payingId) ?? null;

  const columns = useMemo<DataColumn<PayoutRow>[]>(
    () => [
      {
        id: "payee",
        header: "Payee",
        mobile: "title",
        truncate: false,
        cell: (row) => (
          <PersonCell
            name={row.ownerDisplayName}
            secondary={`Ref ${payoutReference(row.payoutId)}`}
            href={list.panelHref(row.payoutId)}
            Link={list.panel.PanelLink}
          />
        ),
      },
      {
        id: "status",
        header: "Status",
        width: "216px",
        mobile: "badge",
        truncate: false,
        cell: (row) => <MappedStatusBadge status={row.status} present={presentPayoutStatus} />,
      },
      {
        id: "amount",
        header: "Amount",
        width: "128px",
        numeric: true,
        mobile: "meta",
        truncate: false,
        cell: (row) => <StaffMoney minor={row.netPence} />,
      },
      {
        id: "holds",
        header: "On hold",
        width: "232px",
        hideBelow: "xl",
        mobile: "meta",
        truncate: false,
        cell: (row) => holdsText(row),
      },
      {
        id: "source",
        header: "Source",
        width: "160px",
        hideBelow: "xl",
        mobile: "hidden",
        cell: (row) => payoutSourceLabel(row.source),
      },
      {
        id: "due",
        header: "Due",
        width: "136px",
        sortable: true,
        defaultSortDirection: "asc",
        mobile: "meta",
        truncate: false,
        cell: (row) => <StaffDate value={row.payoutDueAt} />,
      },
      {
        id: "created",
        header: "Created",
        width: "176px",
        sortable: true,
        defaultSortDirection: "desc",
        hideBelow: "lg",
        mobile: "hidden",
        truncate: false,
        cell: (row) => (row.createdAt ? <StaffDate value={row.createdAt} withTime /> : null),
      },
    ],
    [list.panelHref, list.panel.PanelLink],
  );

  const sourceChip = filterChip(
    payoutsList,
    state,
    list.navigate,
    "source",
    (value) => `Source: ${payoutSourceLabel(value)}`,
  );
  const openedPay = opened
    ? markPaidAction(opened, canMarkPaid, () => setPayingId(opened.payoutId))
    : null;

  return (
    <>
      <ListPage<PayoutRow>
        title="Payouts"
        description="Money owed to artists and owners after a sale. Mark a due payout paid once the transfer has left the bank."
        Link={list.Link}
        listKey="lax-admin.payouts"
        views={list.views}
        search={list.search}
        filters={
          <FilterSheet
            title="Filter payouts"
            sections={[
              {
                kind: "radio",
                id: "source",
                label: "Source",
                anyLabel: "Any source",
                options: ADMIN_PAYOUT_SOURCES.map((source) => ({
                  value: source,
                  label: payoutSourceLabel(source),
                })),
                value: state.filters.source ?? "",
              },
            ]}
            onApply={(values) =>
              list.navigate(payoutsList.href(state, { source: (values.source as string) || null }))
            }
          />
        }
        activeFilters={[...list.searchChip, ...sourceChip]}
        onClearFilters={list.clearFilters}
        loading={list.pending}
        filtered={list.filtered}
        error={
          loadFailed
            ? {
                title: "Payouts did not load",
                description: "Something went wrong on our side. Try again in a moment.",
                onRetry: () => list.navigate(payoutsList.href(state)),
              }
            : null
        }
        empty={
          state.view === "due"
            ? {
                illustration: "ledger",
                title: "Nothing due to pay",
                description: "Payouts become due once the refund period on the sale has ended.",
              }
            : state.view === "refund_review"
              ? {
                  illustration: "ledger",
                  title: "No refunds to review",
                  description:
                    "When a refund on an order goes through, the artist's payout waits here for you to confirm how much comes off it.",
                }
              : state.view === "owed_back"
                ? {
                    illustration: "ledger",
                    title: "Nothing owed back",
                    description:
                      "When a refund is reviewed after the artist was paid, the amount to recover appears here.",
                  }
                : {
                    illustration: "ledger",
                    title: "No payouts yet",
                    description:
                      "Money owed to artists and owners appears here once a sale has completed.",
                  }
        }
        noResults={{ noun: "payouts" }}
        table={{
          columns,
          data: page.items,
          getRowId: (row) => row.payoutId,
          defaultDensity: "comfortable",
          defaultHiddenColumns: ["created"],
          ...list.sort,
          onRowOpen: (row) => list.panel.open(row.payoutId),
          rowHref: (row) => list.panelHref(row.payoutId),
          activeRowId: list.panel.openId,
          rowActions: {
            label: (row) => `Actions for the payout to ${row.ownerDisplayName}`,
            actions: (row) =>
              [
                {
                  id: "open",
                  label: "Open details",
                  icon: PanelRight,
                  onSelect: () => list.panel.open(row.payoutId),
                },
                reviewAction(row, canMarkPaid, () => setReviewingId(row.payoutId)),
                markPaidAction(row, canMarkPaid, () => setPayingId(row.payoutId)),
                {
                  id: "copy",
                  label: "Copy payout reference",
                  icon: Copy,
                  onSelect: () => copyReference(row),
                },
              ].filter((action): action is OverflowAction => action !== null),
          },
        }}
        pageSize={list.pageSize}
        pagination={list.pagination}
      />

      <DetailPanel
        open={opened !== null}
        {...list.panel.queueProps}
        onOpenChange={list.panel.onOpenChange}
        title={opened ? `Payout to ${opened.ownerDisplayName}` : "Payout"}
        status={
          opened ? (
            <>
              <MappedStatusBadge status={opened.status} present={presentPayoutStatus} />
              {holdsText(opened) ? (
                <StatusBadge tone="warning">On hold: {holdsText(opened)}</StatusBadge>
              ) : null}
            </>
          ) : null
        }
        meta={
          opened && figures
            ? [
                {
                  label: figures.paid ? "Net paid" : "Net to pay",
                  value: figures.provisional ? (
                    <>
                      {formatStaffMoney(figures.netPence)}{" "}
                      <span className="text-staff-muted">(provisional until reviewed)</span>
                    </>
                  ) : (
                    formatStaffMoney(figures.netPence)
                  ),
                },
                { label: "Due", value: formatStaffDate(opened.payoutDueAt) },
              ]
            : []
        }
        summary={
          opened && figures
            ? knownFacts([
                { label: "Sale price", value: formatStaffMoney(opened.grossPence), numeric: true },
                {
                  label: "LAX fees",
                  value: formatStaffMoney(-opened.deductionsPence),
                  numeric: true,
                },
                ...(figures.showRefunded
                  ? [
                      {
                        label: "Refunded",
                        value: (
                          <>
                            {formatStaffMoney(-figures.refundedPence)}
                            {figures.provisional || (figures.paid && toReviewOpened) ? (
                              <span className="text-staff-muted"> (to review)</span>
                            ) : null}
                          </>
                        ),
                        numeric: true,
                      },
                    ]
                  : []),
                // Already paid: the net stays as paid, and the review decides what comes back.
                ...(figures.paid && figures.owedBackPence > 0
                  ? [
                      {
                        label: "Owed back",
                        value: (
                          <>
                            {formatStaffMoney(figures.owedBackPence)}
                            <span className="text-staff-muted"> (proposed, until reviewed)</span>
                          </>
                        ),
                        numeric: true,
                      },
                    ]
                  : []),
                { label: "Source", value: payoutSourceLabel(opened.source) },
                // How it was paid, once it has been.
                ...(opened.paidAt
                  ? [
                      {
                        label: "Paid",
                        value: formatStaffDateTime(opened.paidAt),
                      },
                    ]
                  : []),
                ...(opened.paidReference
                  ? [
                      {
                        label: "Transfer reference",
                        value: opened.paidReference,
                        copyValue: opened.paidReference,
                      },
                    ]
                  : []),
                {
                  label: "Payout reference",
                  value: payoutReference(opened.payoutId),
                  copyValue: opened.payoutId,
                },
              ])
            : []
        }
        footer={
          opened && toReviewOpened ? (
            // While a refund waits for review, reviewing it is the next step: it takes the place
            // of Mark paid.
            <StaffButton
              variant="primary"
              icon={<ClipboardCheck aria-hidden />}
              onClick={() => setReviewingId(opened.payoutId)}
            >
              Review refund…
            </StaffButton>
          ) : opened && openedPay ? (
            <StaffButton
              variant="primary"
              icon={<Banknote aria-hidden />}
              {...(openedPay.disabledReason ? { disabledReason: openedPay.disabledReason } : {})}
              onClick={() => setPayingId(opened.payoutId)}
            >
              Mark {formatStaffMoney(opened.netPence)} paid
            </StaffButton>
          ) : null
        }
      >
        {showRefunds ? (
          <PayoutRefundsSection
            loaded={refunds.loaded}
            onRetry={refunds.retry}
            onViewReview={(trigger) => {
              viewTrigger.current = trigger;
              setViewingId(opened?.payoutId ?? null);
            }}
          />
        ) : null}
      </DetailPanel>

      {reviewingId ? (
        <RefundReviewDialog
          payoutId={reviewingId}
          open
          canReview={canMarkPaid}
          // The list refreshes itself; the panel's refunds and figures come from their own read.
          onReviewed={refunds.retry}
          onOpenChange={(open) => {
            if (open) return;
            setReviewingId(null);
            // The link that opened it carries `review=1`; closing takes it off the address.
            const url = new URL(window.location.href);
            if (url.searchParams.has("review")) {
              url.searchParams.delete("review");
              window.history.replaceState(null, "", `${url.pathname}${url.search}`);
            }
          }}
        />
      ) : null}

      {viewingId ? (
        <RefundReviewDialog
          payoutId={viewingId}
          open
          readOnly
          canReview={false}
          onOpenChange={(open) => {
            if (open) return;
            setViewingId(null);
            // The dialog was opened from a button inside the panel: focus goes back to it.
            const trigger = viewTrigger.current;
            requestAnimationFrame(() => trigger?.focus());
          }}
        />
      ) : null}

      {paying ? (
        <MarkPayoutPaidDialog
          payout={paying}
          open
          onOpenChange={(open) => {
            if (!open) setPayingId(null);
          }}
        />
      ) : null}
    </>
  );
}
