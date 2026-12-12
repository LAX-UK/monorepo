import {
  type StatusPresentation,
  defineStatusMap,
  humanizeStatus,
} from "@auction/ui/lax/status-badge";

/** The payout statuses Shop sends. */
export type KnownPortalPayoutStatus = "pending_refund_period" | "due" | "paid" | "cancelled";

export type PortalPayoutStatus = KnownPortalPayoutStatus | (string & {});

export const PORTAL_PAYOUT_STATUSES = {
  pending_refund_period: { label: "In cancellation period", tone: "neutral" },
  due: { label: "Due", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral", shape: "check" },
} as const satisfies Record<KnownPortalPayoutStatus, StatusPresentation>;

const present = defineStatusMap(PORTAL_PAYOUT_STATUSES);

/**
 * A payout's status as the kit badge shows it. Money in a state this app does not know is not
 * "nothing to see": it keeps its own words, humanised, in the warning tone so someone looks.
 */
export function resolvePortalPayoutStatusPresentation(
  status: PortalPayoutStatus,
): StatusPresentation {
  if (Object.hasOwn(PORTAL_PAYOUT_STATUSES, status)) return present(status);
  return { label: humanizeStatus(status), tone: "warning" };
}
