import { requiresSecondPerson } from "./payout-amounts.js";
import { addBusinessDays } from "./payout-clearing.js";
import { PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR } from "./payout-send-now.js";
import { LONDON_WORKING_CALENDAR, type WorkingCalendar } from "./working-hours.js";

/**
 * Second-person approval for payouts. Public API:
 * - `DEFAULT_FOUR_EYES_THRESHOLD_MINOR`: £10,000.00, the default for single payouts and batches.
 * - `paymentNeedsApproval(netMinor, threshold)` and `batchNeedsApproval(totalMinor, threshold)`.
 * - `evaluateApprover(...)`: the approver is never the requester; an adjustment is never approved
 *   by the person who added it.
 * - `approvalStillValid(approved, current)`: an approval holds only for the figures it was given
 *   for; any change in net or lines voids it.
 * - `outsideStripeApprovalWindow(approvedOn, calendar?)`: reminder on the 4th working day, valid until
 *   the 5th (`approvedOn` is the London date of the approval).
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

export type ApprovalWindow = {
  /** The 4th working day after the approval: finance is reminded. */
  remindOn: string;
  /** The 5th working day: the last day the approval is valid. It is flagged lapsed from the next. */
  validUntil: string;
};

/**
 * From the day approved (the London date of the approval): reminded on the 4th working day, valid
 * until the 5th. Working days follow the calendar given, London's by default.
 */
export function outsideStripeApprovalWindow(
  approvedOn: string,
  calendar: WorkingCalendar = LONDON_WORKING_CALENDAR,
): ApprovalWindow {
  return {
    remindOn: addBusinessDays(approvedOn, OUTSIDE_STRIPE_APPROVAL_REMINDER_WORKING_DAY, calendar),
    validUntil: addBusinessDays(approvedOn, OUTSIDE_STRIPE_APPROVAL_WORKING_DAYS, calendar),
  };
}

export type ApprovalStanding = "current" | "remind" | "lapsed";

export function outsideStripeApprovalStanding(
  approvedOn: string,
  today: string,
  calendar: WorkingCalendar = LONDON_WORKING_CALENDAR,
): ApprovalStanding {
  const window = outsideStripeApprovalWindow(approvedOn, calendar);
  if (today > window.validUntil) return "lapsed";
  if (today >= window.remindOn) return "remind";
  return "current";
}
