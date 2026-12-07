import type { IPayoutRepository, IPayoutSendRepository } from "@auction/persistence/interfaces";
import type { Payout } from "@auction/types";
import type { BillDuePublisher } from "../payout-bill-due.js";

/**
 * A payout sent through Stripe is `paid` once Stripe has confirmed every one of its transfers as
 * created (the money is then in the seller's Stripe balance). Called under the payout's row lock by
 * whoever last learns something about its transfers: the send, once it has settled the payout as
 * `in_transit`, or the Stripe event that confirms the last transfer.
 *
 * Returns the paid payout, or `null` when it is not in transit, has nothing to confirm, or still
 * waits on a transfer. A payout with a refused, pending or unconfirmed transfer is never paid.
 */
export async function settlePaidIfConfirmed(input: {
  r: IPayoutRepository;
  s: IPayoutSendRepository;
  events: BillDuePublisher;
  payoutId: string;
  now?: Date;
}): Promise<Payout | null> {
  const { r, s, events, payoutId } = input;
  const payout = await r.findById(payoutId);
  if (!payout || payout.status !== "in_transit") return null;
  const rows = (await s.listStripeDisbursements(payoutId)).filter((row) => !row.legacy);
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const key = row.lineId ?? "extra";
    const seen = latest.get(key);
    if (!seen || row.attempt > seen.attempt) latest.set(key, row);
  }
  const current = [...latest.values()];
  if (current.length === 0) return null;
  if (!current.every((row) => row.status === "created" && row.stripeConfirmedAt !== null)) {
    return null;
  }
  const paid = await r.updateStatusIfCurrent(payoutId, "in_transit", {
    status: "paid",
    processedAt: input.now ?? new Date(),
    failureReason: null,
    paidMethod: "stripe",
  });
  if (!paid) return null;
  await events.publish({
    aggregateType: "payout",
    aggregateId: paid.id,
    eventType: "payout.paid",
    payload: {
      legalEntityId: paid.legalEntityId,
      status: paid.status,
      stripeTransferId: null,
      grossAmount: paid.grossAmount,
      platformFee: paid.platformFee,
      stripeFee: paid.stripeFee,
      netAmount: paid.netAmount,
      currency: paid.currency,
      processedAt: paid.processedAt?.toISOString() ?? null,
      via: "stripe_reconcile",
    },
    actorUserId: null,
    actingLegalEntityId: paid.legalEntityId,
  });
  return paid;
}
