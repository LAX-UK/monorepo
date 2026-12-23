import { Counter } from "prom-client";

const marketingConsentRecordTotal = new Counter({
  name: "marketing_consent_record_total",
  help: "Value-free outcomes of recording and revoking carried marketing consent",
  labelNames: ["action_kind", "outcome"] as const,
});

export type MarketingConsentRecordOutcome =
  | "recorded"
  | "revoked_restart"
  | "revoked_withdrawn"
  | "pending_skipped"
  | "failed";

/** `all` stands for a revoke that covers every kind of action at once. */
export function recordMarketingConsentRecordOutcome(
  actionKind: string,
  outcome: MarketingConsentRecordOutcome,
  count = 1,
): void {
  if (count > 0) marketingConsentRecordTotal.inc({ action_kind: actionKind, outcome }, count);
}
