import { Counter } from "prom-client";

const marketingCarriedConversionTotal = new Counter({
  name: "marketing_carried_conversion_total",
  help: "Value-free outcomes of building a server conversion from carried marketing consent",
  labelNames: ["name", "outcome"] as const,
});

export type MarketingCarriedConversionOutcome =
  | "staged"
  | "no_record"
  | "revoked"
  | "expired"
  | "duplicate"
  | "failed"
  | "flag_off";

export function recordMarketingCarriedConversionOutcome(
  name: "Purchase" | "CompleteRegistration",
  outcome: MarketingCarriedConversionOutcome,
): void {
  marketingCarriedConversionTotal.inc({ name, outcome });
}
