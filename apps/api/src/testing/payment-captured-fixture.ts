import type { Database } from "@auction/db";
import { domainEvent } from "@auction/db/schema";

/**
 * The capture event a real payment has: the moment its money counted as paid, which is what a
 * payout's hold counts from. A fixture that inserts a captured payment directly records it here, as
 * the capture path does, so the sale can be prepared.
 */
export async function recordCaptured(
  db: Pick<Database, "insert">,
  paymentId: string,
  at: Date = new Date(Date.now() - 3 * 86_400_000),
): Promise<void> {
  await db.insert(domainEvent).values({
    aggregateType: "payment",
    aggregateId: paymentId,
    eventType: "payment.captured",
    payload: { paymentId, capturedAt: at.toISOString() },
    producer: "integration-test",
    schemaVersion: 1,
    occurredAt: at,
  });
}
