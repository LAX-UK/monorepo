import type { StatusBadgeTone } from "@auction/ui/lax";

/**
 * The tone each shared state takes in both staff tools, so one state never shows two colours
 * (CRF-7). Payment, refund and publishing states mean the same thing in Bid admin and lax admin,
 * so their tones live here and each app's status map reads them; labels stay with the app.
 *
 * - Something done well is `success`; waiting on someone is `warning`; a failure is `danger`.
 * - A settled or closed state that needs nothing from staff is `neutral`: refunded, cancelled,
 *   archived. Red stays for failures, so a cancelled payment is not an alarm.
 * - Draft is always `neutral`: nothing has happened to it yet.
 */
export const STAFF_STATUS_TONES = {
  payment: {
    pending: "warning",
    pending_payment: "warning",
    requires_action: "warning",
    requires_manual_review: "warning",
    authorised: "info",
    authorized: "info",
    captured: "success",
    paid: "success",
    failed: "danger",
    payment_failed: "danger",
    disputed: "danger",
    cancelled: "neutral",
    expired: "neutral",
    refunded: "neutral",
    partially_refunded: "neutral",
  },
  refund: {
    pending: "warning",
    processing: "warning",
    succeeded: "neutral",
    refunded: "neutral",
    failed: "danger",
    cancelled: "neutral",
  },
  publishing: {
    draft: "neutral",
    scheduled: "info",
    in_review: "info",
    published: "success",
    live: "success",
    unpublished: "neutral",
    archived: "neutral",
  },
} as const satisfies Readonly<Record<string, Readonly<Record<string, StatusBadgeTone>>>>;

/** A family of states whose tones are shared across both staff tools. */
export type StaffStatusFamily = keyof typeof STAFF_STATUS_TONES;

/** A state the shared map knows, in one family: `StaffStatusOf<"refund">` is "pending" | …. */
export type StaffStatusOf<F extends StaffStatusFamily> = keyof (typeof STAFF_STATUS_TONES)[F];

/**
 * The shared tone for a state: `staffStatusTone("refund", "succeeded")` is `neutral`. A state the
 * map does not know yet is `neutral`, like `defineStatusMap`, so a new API value still renders.
 */
export function staffStatusTone(family: StaffStatusFamily, status: string): StatusBadgeTone {
  const tones: Readonly<Record<string, StatusBadgeTone | undefined>> = STAFF_STATUS_TONES[family];
  return Object.hasOwn(tones, status) ? (tones[status] ?? "neutral") : "neutral";
}
