import type { Database } from "@auction/db";
import type { IDisputePayerReader } from "@auction/persistence/interfaces";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";
import type { IChargeRefundsReader } from "../stripe/stripe-charge-refunds.js";

/** Who paid a disputed charge. */
export interface IDisputedChargePayerResolver {
  /** The account that paid the charge, or null when it cannot be told. */
  legalEntityIdOf(
    tx: Database,
    charge: { chargeId: string; paymentIntentId: string | null },
  ): Promise<string | null>;
}

/**
 * The payer of a charge no single invoice matches: the account of the "Pay several" group the
 * charge settled, else the account behind the Stripe customer the charge was made for. A payer
 * that cannot be found, or that Stripe cannot be asked about, is unknown, never guessed.
 */
export class DisputedChargePayerResolver implements IDisputedChargePayerResolver {
  constructor(
    private readonly reader: IDisputePayerReader,
    private readonly charges: Pick<IChargeRefundsReader, "retrieveCharge">,
  ) {}

  async legalEntityIdOf(
    tx: Database,
    charge: { chargeId: string; paymentIntentId: string | null },
  ): Promise<string | null> {
    const group = await this.reader.buyerOfGroupChargeInTransaction(tx, charge);
    if (group) return group;
    try {
      const { customer } = await this.charges.retrieveCharge(charge.chargeId);
      const customerId = typeof customer === "string" ? customer : (customer?.id ?? null);
      if (!customerId) return null;
      return await this.reader.legalEntityOfStripeCustomerInTransaction(tx, customerId);
    } catch (e) {
      recordMoneyPathEvent("dispute_charge_payer_lookup_failed");
      console.error(
        JSON.stringify({
          msg: "dispute_charge_payer_lookup_failed",
          chargeId: charge.chargeId,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
      return null;
    }
  }
}
