import type { PayoutsStaffRow } from "@/lib/admin/finance/payouts-staff-list.vm";
import { StatusBadge } from "@auction/staff-ui";

/**
 * "Needs attention" for a `sending` payout the reconcile flagged: a transfer on it has been unknown
 * for a day. The date it was flagged ("Tue 8 Dec, 10:00 GMT") is in the accessible text, and
 * visible beside the badge where `showSince` is set (the Needs attention view, where age matters).
 */
export function PayoutNeedsAttentionBadge({
  row,
  showSince = false,
}: {
  row: Pick<PayoutsStaffRow, "needsAttention" | "needsAttentionSince">;
  showSince?: boolean;
}) {
  if (!row.needsAttention) return null;
  const since = row.needsAttentionSince;
  return (
    <>
      <StatusBadge tone="warning">
        Needs attention
        {since && !showSince ? <span className="sr-only"> since {since}</span> : null}
      </StatusBadge>
      {since && showSince ? (
        <span className="basis-full text-xs text-staff-muted">since {since}</span>
      ) : null}
    </>
  );
}
