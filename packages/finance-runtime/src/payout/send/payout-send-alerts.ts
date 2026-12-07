import type { ITransactionRunner } from "@auction/persistence/interfaces";
import type { IUnappliedMoneyRecorder } from "../../unapplied-money.recorder.js";
import type { IPayoutSendAlerts } from "./payout-send-recovery.service.js";

type Reason = "payout_send_stalled" | "payout_outcome_unknown" | "payout_late_transfer";

/**
 * Tells finance, with the ops inbox copied, that a send is stuck or a transfer turned up that was
 * not expected. Each alert is a finance task through the same path as other money that could not be
 * applied. A task is written once for a payout (or transfer) a day, however often the sweep looks
 * again, so a payout that stays stuck is raised daily and not every five minutes.
 */
export class UnappliedMoneyPayoutSendAlerts implements IPayoutSendAlerts {
  constructor(
    private readonly runner: ITransactionRunner,
    private readonly recorder: Pick<IUnappliedMoneyRecorder, "record">,
    private readonly today: () => string = () => new Date().toISOString().slice(0, 10),
  ) {}

  stalled(input: Parameters<IPayoutSendAlerts["stalled"]>[0]): Promise<void> {
    return this.write(
      "payout_send_stalled",
      `payout_send_stalled:${input.payoutId}`,
      input.amountMinor,
      input.currency,
    );
  }

  outcomeUnknown(input: Parameters<IPayoutSendAlerts["outcomeUnknown"]>[0]): Promise<void> {
    return this.write(
      "payout_outcome_unknown",
      `payout_outcome_unknown:${input.disbursementId}:${input.overdue ? "overdue" : "hour"}`,
      input.amountMinor,
      input.currency,
    );
  }

  lateTransfer(input: Parameters<IPayoutSendAlerts["lateTransfer"]>[0]): Promise<void> {
    // Once per Stripe transfer, however often its event is delivered.
    return this.writeOnce(
      "payout_late_transfer",
      `payout_late_transfer:${input.stripeTransferId}:${input.conflict ? "conflict" : "recorded"}`,
      input.amountMinor,
      input.currency,
    );
  }

  private write(reason: Reason, key: string, amountCents: number, currency: string) {
    return this.writeOnce(reason, `${key}:${this.today()}`, amountCents, currency);
  }

  private async writeOnce(
    reason: Reason,
    stripeEventId: string,
    amountCents: number,
    currency: string,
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
          stripeEventId,
          amountCents,
          currency,
        },
        null,
      ),
    );
  }
}
