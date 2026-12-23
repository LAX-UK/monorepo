import type { Payout } from "@auction/types";
import type { DomainEventPublishInput } from "../domain-event-sink-port.js";

/**
 * The statuses a payout reaches when it stops taking lines: `sending` when pay is pressed, or one
 * of the others through the single-transfer step. A payout is
 * billed to the books once, when it first reaches one of them (a payout paid by hand is billed by
 * its `payout.paid` event, which carries the bill).
 */
const BILL_DUE_STATUSES = ["sending", "in_transit", "failed", "transfer_blocked"] as const;
type BillDueStatus = (typeof BILL_DUE_STATUSES)[number];

function isBillDueStatus(status: string): status is BillDueStatus {
  return (BILL_DUE_STATUSES as readonly string[]).includes(status);
}

/** Where the event is written: the transaction that moved the payout, so both commit or neither. */
export interface BillDuePublisher {
  publish(event: DomainEventPublishInput): Promise<void>;
}

/**
 * Tells the books that a payout's figures are final. Written in the same transaction as the move,
 * and only when the payout really left `scheduled` (a payout kept open, or moved to a status that
 * is not a stopping point, announces nothing). Repeating it is harmless: the books raise the bill
 * only when none exists.
 */
export async function announceBillDue(events: BillDuePublisher, moved: Payout): Promise<void> {
  if (!isBillDueStatus(moved.status)) return;
  await events.publish({
    aggregateType: "payout",
    aggregateId: moved.id,
    eventType: "payout.bill_due",
    payload: {
      legalEntityId: moved.legalEntityId,
      netAmount: moved.netAmount,
      currency: moved.currency,
      status: moved.status,
    },
    actorUserId: null,
    actingLegalEntityId: moved.legalEntityId,
  });
}
