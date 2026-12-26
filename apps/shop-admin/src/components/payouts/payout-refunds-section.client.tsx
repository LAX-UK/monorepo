"use client";

import { loadPayoutRefundReview } from "@/server/application/admin-operations-actions.server";
import {
  REVIEW_LOAD_FAILED,
  refundListLine,
  refundStatusLabel,
} from "@/server/domain/payout-refund-review.vm";
import type { AdminPayoutRefundReview } from "@auction/shop-contracts";
import {
  Notice,
  PanelSection,
  Skeleton,
  StaffButton,
  StatusBadge,
  formatStaffMoney,
} from "@auction/staff-ui";
import { useCallback, useEffect, useRef, useState } from "react";

type Loaded =
  | { status: "loading" }
  | { status: "failed" }
  /** The payout has no order line (a third-party or original sale), so it has no refunds. */
  | { status: "none" }
  | { status: "ready"; review: AdminPayoutRefundReview };

/**
 * Reads the payout's refunds when the panel opens, and says each one's state. The panel's figures
 * use the same read, so it is loaded once by the panel and handed down.
 */
export function usePayoutRefunds(payoutId: string | null, enabled: boolean) {
  const [state, setState] = useState<{ payoutId: string; loaded: Loaded } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(0);

  const load = useCallback(async (id: string) => {
    const mine = ++latest.current;
    // An answer for a payout that is no longer the one asked for is dropped.
    const settle = (loaded: Loaded) => {
      if (mine === latest.current) setState({ payoutId: id, loaded });
    };
    setState({ payoutId: id, loaded: { status: "loading" } });
    try {
      const result = await loadPayoutRefundReview(id);
      settle(
        result.status === "ok"
          ? { status: "ready", review: result.data }
          : // A payout with no order line has no refunds to read: not an error.
            result.status === "not_found"
            ? { status: "none" }
            : { status: "failed" },
      );
    } catch {
      settle({ status: "failed" });
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry press.
  useEffect(() => {
    if (payoutId && enabled) void load(payoutId);
    else latest.current++;
  }, [payoutId, enabled, load, attempt]);

  // Until the read for this payout has landed, the previous payout's refunds are not shown.
  const loaded: Loaded =
    state && state.payoutId === payoutId ? state.loaded : { status: "loading" };
  return { loaded, retry: () => setAttempt((n) => n + 1) };
}

/** "Refunds on this order": every refund on the payout and where it stands. */
export function PayoutRefundsSection({
  loaded,
  onRetry,
  onViewReview,
}: {
  loaded: Loaded;
  onRetry: () => void;
  /** A reviewed refund's "View review" was pressed; `trigger` is the button, for focus on close. */
  onViewReview?: (trigger: HTMLElement) => void;
}) {
  return (
    <PanelSection title="Refunds on this order">
      {loaded.status === "loading" ? (
        <output aria-label="Loading the refunds" className="flex flex-col gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </output>
      ) : loaded.status === "failed" ? (
        <Notice
          tone="danger"
          alert
          title={REVIEW_LOAD_FAILED}
          actions={
            <StaffButton size="sm" variant="secondary" onClick={onRetry}>
              Try again
            </StaffButton>
          }
        />
      ) : loaded.status === "none" || loaded.review.adjustments.length === 0 ? (
        <p className="text-staff-sm text-staff-muted">No refunds on this payout.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {loaded.review.adjustments.map((adjustment) => {
            const status = refundStatusLabel(adjustment);
            return (
              <li
                key={adjustment.adjustmentId}
                className="flex items-baseline justify-between gap-3 text-staff-sm text-staff-fg"
              >
                <span className="min-w-0 break-words">{refundListLine(adjustment)}</span>
                <span className="flex shrink-0 items-baseline gap-2">
                  {onViewReview &&
                  (adjustment.status === "reviewed" || adjustment.status === "applied") ? (
                    <StaffButton
                      variant="link"
                      size="sm"
                      aria-label={`View review of ${formatStaffMoney(adjustment.refundPence)} refund`}
                      onClick={(event) => onViewReview(event.currentTarget)}
                    >
                      View review
                    </StaffButton>
                  ) : null}
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </PanelSection>
  );
}
