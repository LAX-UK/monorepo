import type { PayoutsStaffRow } from "@/lib/admin/finance/payouts-staff-list.vm";
import { StatusBadge } from "@auction/staff-ui";

/**
 * "Needs attention" for a payout whose send stopped and ran out of automatic retries. Shown beside
 * the status; the date is in the accessible text so a screen reader hears when it was flagged.
 */
export function PayoutNeedsAttentionBadge({
  row,
}: {
  row: Pick<PayoutsStaffRow, "needsAttention" | "needsAttentionSince">;
}) {
  if (!row.needsAttention) return null;
  return (
    <StatusBadge tone="warning">
      Needs attention
      {row.needsAttentionSince ? (
        <span className="sr-only"> since {row.needsAttentionSince}</span>
      ) : null}
    </StatusBadge>
  );
}
