import type { ITransactionRunner } from "@auction/persistence/interfaces";
import type { IUnappliedMoneyRecorder } from "../../unapplied-money.recorder.js";
import type { IPayoutSendAlerts } from "./payout-send-recovery.service.js";

/**
 * Tells finance, with the ops inbox copied, that a send is stuck. Each alert is a finance task
 * through the same path as other money that could not be applied. A task is written once for a
 * payout (or transfer) a day, however often the sweep looks again, so a payout that stays stuck is
 * raised daily and not every five minutes.
 */
export class UnappliedMoneyPayoutSendAlerts implements IPayoutSendAlerts {
  constructor(
    private readonly runner: ITransactionRunner,
    private readonly recorder: Pick<IUnappliedMoneyRecorder, "record">,
    private readonly today: () => string = () => new Date().toISOString().slice(0, 10),
  ) {}

  stalled(input: { payoutId: string; amountMinor: number; since: Date }): Promise<void> {
    return this.write(
      "payout_send_stalled",
      `payout_send_stalled:${input.payoutId}`,
      input.amountMinor,
    );
  }

  outcomeUnknown(input: {
    payoutId: string;
    disbursementId: string;
    amountMinor: number;
    since: Date;
  }): Promise<void> {
    return this.write(
      "payout_outcome_unknown",
      `payout_outcome_unknown:${input.disbursementId}`,
      input.amountMinor,
    );
  }

  private async write(
    reason: "payout_send_stalled" | "payout_outcome_unknown",
    key: string,
    amountCents: number,
  ): Promise<void> {
    await this.runner.runInTransaction((tx) =>
      this.recorder.record(
        tx,
        {
          reason,
          paymentId: null,
          paymentGroupId: null,
          stripePaymentIntentId: null,
          stripeChargeId: null,
          stripeCustomerId: null,
          stripeEventId: `${key}:${this.today()}`,
          amountCents,
          currency: "GBP",
        },
        null,
      ),
    );
  }
}
