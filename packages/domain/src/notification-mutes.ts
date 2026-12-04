/**
 * What an organisation mute silences.
 *
 * A mute ("Don't notify me about this organisation") only quiets informational notices. Notices
 * that carry an obligation, a decision, money or security are always delivered, in-app and by
 * email, because missing them costs the person or the organisation: an unpaid invoice, a won lot,
 * an agreement waiting for acceptance, a role change. Extend this table, not the callers.
 *
 * Covered by the policy as notice types are added: a bid refused for a limit is informational
 * and in-app only, so a mute may quiet it. The collection visit notices (booked, changed,
 * cancelled, the day-before reminder) are informational like "ready for collection": each has its
 * email, which a mute does not stop.
 */
export const NOTIFICATION_ALWAYS_DELIVERED_TYPES = [
  // Money owed or received: payment due (the invoice) and won lots.
  "payment_due",
  "payment_reminder",
  "buyer_default_notice",
  "lot_won",
  // A payout that did not reach the bank, a delivery quote waiting to be accepted, and the team's
  // answer that it cannot deliver (the buyer decides how to get the work instead).
  "payout_problem",
  "delivery_quote_ready",
  "delivery_quote_declined",
  // Consignments waiting for the person to act.
  "consignment_agreement_reminder",
  "submission_changes_requested",
  // Identity, compliance and security.
  "kyc_resubmission_required",
  "source_of_funds_documents_requested",
  "source_of_funds_approved",
  "source_of_funds_rejected",
  // Membership: a member left the organisation.
  "organisation_member_left",
  // Payout bank account changed: a fraud route, so the people who handle the money always hear.
  "payout_bank_changed",
  // Roles and access.
  "staff_role_expired",
  "staff_role_expired_admin",
  "staff_role_changed",
  "staff_role_changed_admin",
  // A decision on a request to bid, and a change to the limit it bids under.
  "sale_registration_decided",
  "bidding_limit_changed",
  // A member's request for access, waiting for a decision, and the decision.
  "access_requested",
  "access_request_decided",
] as const;

const ALWAYS_DELIVERED = new Set<string>(NOTIFICATION_ALWAYS_DELIVERED_TYPES);

/** Whether a mute may silence this notice. Required notices always get through. */
export function notificationIsMutable(type: string): boolean {
  return !ALWAYS_DELIVERED.has(type);
}

/**
 * Whether a notice is silenced for its recipient: it is about an account they muted and it is
 * informational. Personal notices (no account) are never muted.
 */
export function notificationSilencedByMute(
  notice: { type: string; legalEntityId: string | null | undefined },
  mutedAccountIds: ReadonlySet<string> | readonly string[],
): boolean {
  if (notice.legalEntityId == null || !notificationIsMutable(notice.type)) return false;
  const muted =
    mutedAccountIds instanceof Set
      ? mutedAccountIds.has(notice.legalEntityId)
      : (mutedAccountIds as readonly string[]).includes(notice.legalEntityId);
  return muted;
}

/**
 * Notices whose push or WhatsApp alert goes out during a person's quiet hours too: a payout bank
 * change someone did not make, and the alerts that protect a bid or a payment (being outbid, a
 * won lot, an invoice, its reminders and a default notice). Quiet hours skip every other push
 * rather than delay it. Email is never held back by quiet hours, so it is not decided here.
 */
export const NOTIFICATION_IGNORES_QUIET_HOURS_TYPES = [
  "payout_bank_changed",
  "outbid",
  "lot_won",
  "payment_due",
  "payment_reminder",
  "buyer_default_notice",
] as const;

const IGNORES_QUIET_HOURS = new Set<string>(NOTIFICATION_IGNORES_QUIET_HOURS_TYPES);

export function notificationIgnoresQuietHours(type: string): boolean {
  return IGNORES_QUIET_HOURS.has(type);
}
