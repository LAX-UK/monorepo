import { type StatusPresentation, defineStatusMap } from "@auction/ui/lax/status-badge";

export type PortalPayoutStatus =
  | "pending_refund_period"
  | "due"
  | "paid"
  | "cancelled"
  | (string & {});

export const PORTAL_PAYOUT_STATUSES = {
  pending_refund_period: { label: "In cancellation period", tone: "neutral" },
  due: { label: "Due", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
} as const;

const present = defineStatusMap(PORTAL_PAYOUT_STATUSES);

/** A payout's status as the kit badge shows it; an unknown status keeps its own words, neutral. */
export function resolvePortalPayoutStatusPresentation(
  status: PortalPayoutStatus,
): StatusPresentation {
  return present(status);
}
