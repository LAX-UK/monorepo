"use client";

import { loadPayoutRefundReview } from "@/server/application/admin-operations-actions.server";
import {
  REVIEW_LOAD_FAILED,
  refundListLine,
  refundStatusLabel,
} from "@/server/domain/payout-refund-review.vm";
import type { AdminPayoutRefundReview } from "@auction/shop-contracts";
import { Notice, PanelSection, Skeleton, StaffButton, StatusBadge } from "@auction/staff-ui";
import { useCallback, useEffect, useState } from "react";

type Loaded =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; review: AdminPayoutRefundReview };

/**
 * Reads the payout's refunds when the panel opens, and says each one's state. The panel's figures
 * use the same read, so it is loaded once by the panel and handed down.
 */
export function usePayoutRefunds(payoutId: string | null, enabled: boolean) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async (id: string) => {
    setLoaded({ status: "loading" });
    try {
      const result = await loadPayoutRefundReview(id);
      setLoaded(
        result.status === "ok" ? { status: "ready", review: result.data } : { status: "failed" },
      );
    } catch {
      setLoaded({ status: "failed" });
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry press.
  useEffect(() => {
    if (payoutId && enabled) void load(payoutId);
  }, [payoutId, enabled, load, attempt]);

  return { loaded, retry: () => setAttempt((n) => n + 1) };
}

/** "Refunds on this order": every refund on the payout and where it stands. */
export function PayoutRefundsSection({
  loaded,
  onRetry,
}: {
  loaded: Loaded;
  onRetry: () => void;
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
      ) : loaded.review.adjustments.length === 0 ? (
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
                <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
              </li>
            );
          })}
        </ul>
      )}
    </PanelSection>
  );
}
