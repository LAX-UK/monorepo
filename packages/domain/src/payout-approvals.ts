import { requiresSecondPerson } from "./payout-amounts.js";
import { addBusinessDays } from "./payout-clearing.js";
import { PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR } from "./payout-send-now.js";

/**
 * Second-person approval for payouts. Public API:
 * - `DEFAULT_FOUR_EYES_THRESHOLD_MINOR`: £10,000.00, the default for single payouts and batches.
 * - `paymentNeedsApproval(netMinor, threshold)` and `batchNeedsApproval(totalMinor, threshold)`.
 * - `evaluateApprover(...)`: the approver is never the requester; an adjustment is never approved
 *   by the person who added it.
 * - `approvalStillValid(approved, current)`: an approval holds only for the figures it was given
 *   for; any change in net or lines voids it.
 * - `outsideStripeApprovalWindow(approvedOn)`: 5 working days, a reminder on the 4th.
 * - `outsideStripeApprovalStanding(approvedOn, today)`: current, due for a reminder, or lapsed.
 *   A lapse flags the approval; it never unfreezes the payout.
 */
export const DEFAULT_FOUR_EYES_THRESHOLD_MINOR = PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR;

export const OUTSIDE_STRIPE_APPROVAL_WORKING_DAYS = 5;
export const OUTSIDE_STRIPE_APPROVAL_REMINDER_WORKING_DAY = 4;

export function paymentNeedsApproval(netMinor: number, thresholdMinor: number): boolean {
  return requiresSecondPerson(netMinor, thresholdMinor);
}

/** A batch whose total is at or above the threshold needs approval as a whole. */
export function batchNeedsApproval(totalMinor: number, thresholdMinor: number): boolean {
  return requiresSecondPerson(totalMinor, thresholdMinor);
}

export type ApproverRole = "payment" | "adjustment";

export type ApproverDecision =
  | { ok: true }
  | { ok: false; code: "approver_is_requester" | "approver_is_adjuster"; message: string };

/** The person who asked for a payment, or added an adjustment, cannot approve it. */
export function evaluateApprover(input: {
  role: ApproverRole;
  requesterId: string;
  approverId: string;
}): ApproverDecision {
  if (input.requesterId !== input.approverId) return { ok: true };
  return input.role === "payment"
    ? {
        ok: false,
        code: "approver_is_requester",
        message: "You asked for this payment, so someone else needs to approve it.",
      }
    : {
        ok: false,
        code: "approver_is_adjuster",
        message: "You added this adjustment, so someone else needs to approve it.",
      };
}

export type ApprovedFigures = { netMinor: number; lineIds: ReadonlyArray<string> };

/** An approval is only for the net and the lines it was given for. */
export function approvalStillValid(approved: ApprovedFigures, current: ApprovedFigures): boolean {
  if (approved.netMinor !== current.netMinor) return false;
  if (approved.lineIds.length !== current.lineIds.length) return false;
  const now = new Set(current.lineIds);
  return approved.lineIds.every((id) => now.has(id));
}

export type ApprovalWindow = { remindOn: string; lapsesOn: string };

/** From the day approved: reminded on the 4th working day, lapsed on the 5th. */
export function outsideStripeApprovalWindow(approvedOn: string): ApprovalWindow {
  return {
    remindOn: addBusinessDays(approvedOn, OUTSIDE_STRIPE_APPROVAL_REMINDER_WORKING_DAY),
    lapsesOn: addBusinessDays(approvedOn, OUTSIDE_STRIPE_APPROVAL_WORKING_DAYS),
  };
}

export type ApprovalStanding = "current" | "remind" | "lapsed";

export function outsideStripeApprovalStanding(approvedOn: string, today: string): ApprovalStanding {
  const window = outsideStripeApprovalWindow(approvedOn);
  if (today > window.lapsesOn) return "lapsed";
  if (today >= window.remindOn) return "remind";
  return "current";
}
