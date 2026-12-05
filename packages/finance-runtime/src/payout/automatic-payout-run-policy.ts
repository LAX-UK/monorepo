/** Why an automatic payout run was refused. Also the error code the internal endpoint answers with. */
export const AUTOMATIC_PAYOUTS_OFF = "automatic_payouts_off";

export type AutomaticPayoutRunDecision =
  | { allowed: true }
  | { allowed: false; reason: typeof AUTOMATIC_PAYOUTS_OFF };

/**
 * Whether the scheduled bulk payout run may start. The API endpoint and the worker both ask here,
 * so the two paths cannot disagree about when an automatic run is allowed.
 */
export function decideAutomaticPayoutRun(settings: {
  automaticEnabled: boolean;
}): AutomaticPayoutRunDecision {
  return settings.automaticEnabled
    ? { allowed: true }
    : { allowed: false, reason: AUTOMATIC_PAYOUTS_OFF };
}
