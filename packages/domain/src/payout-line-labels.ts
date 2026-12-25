/**
 * What a payout line that is not a sale is called, and whether its note may be shown, for each
 * reader. One table, so the seller's page, the statement and the staff screens agree.
 *
 * Public API:
 * - `payoutLineLabel(kind, audience)`: the line's name.
 * - `payoutLineNoteVisible(kind, audience)`: whether the line's note is shown. A recovery line's
 *   note names a Stripe transfer or a bank reference: staff read it, a seller never does.
 */
export type PayoutLineAudience = "seller" | "staff";

const SELLER_LABEL: Record<string, string> = {
  refund: "Refund to a buyer",
  dispute: "Payment disputed by a buyer",
  chargeback: "Payment reversed by a buyer's bank",
  platform_credit: "Credit from lax",
  adjustment: "Adjustment",
  reversal: "Payout reversed",
  recovery: "Amount recovered",
};

const STAFF_LABEL: Record<string, string> = {
  ...SELLER_LABEL,
  platform_credit: "Credit from LAX",
  recovery: "Recovered from the seller",
};

export function payoutLineLabel(kind: string, audience: PayoutLineAudience): string {
  return (audience === "staff" ? STAFF_LABEL : SELLER_LABEL)[kind] ?? "Adjustment";
}

/** Kinds whose notes are for staff only. */
const STAFF_ONLY_NOTE: ReadonlySet<string> = new Set(["recovery"]);

export function payoutLineNoteVisible(kind: string, audience: PayoutLineAudience): boolean {
  return audience === "staff" || !STAFF_ONLY_NOTE.has(kind);
}
