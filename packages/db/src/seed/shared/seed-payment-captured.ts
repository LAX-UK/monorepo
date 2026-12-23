/**
 * The capture event of seeded payments. A real payment has a `payment.captured` event written when
 * it is captured, and a seller's payout counts its hold from that moment (never from the payment's
 * row date), so a seeded payment that is `captured` without one could never be prepared for a
 * payout. A seed records it here, with the same payload the capture path writes.
 *
 * Test and local seeds only.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "../../schema/index.js";

type SeedDb = PgDatabase<NodePgQueryResultHKT, typeof schema>;

export type SeededCapturedPayment = {
  id: string;
  lotId: string;
  buyerId: string;
  /** The amount paid, in pounds, as stored on the payment. */
  amount: string;
  sellerLegalEntityId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeChargeId?: string | null;
  /** The moment the money counted as paid. */
  capturedAt: Date;
};

/** The events for the payments, in the shape the capture path publishes. */
export function paymentCapturedEventRows(payments: readonly SeededCapturedPayment[]) {
  return payments.map((p) => ({
    aggregateType: "payment",
    aggregateId: p.id,
    eventType: "payment.captured",
    payload: {
      paymentId: p.id,
      lotId: p.lotId,
      userId: p.buyerId,
      amountCents: Math.round(Number(p.amount) * 100),
      capturedAt: p.capturedAt.toISOString(),
      stripeIntentId: p.stripePaymentIntentId ?? null,
      stripeChargeId: p.stripeChargeId ?? null,
      via: "seed",
      buyerName: null,
      buyerEmail: null,
    },
    producer: "seed",
    actingLegalEntityId: p.sellerLegalEntityId ?? null,
    schemaVersion: 1,
    occurredAt: p.capturedAt,
  }));
}

/** Writes the capture event of each payment that has none yet, so a seed can run again. */
export async function recordSeededPaymentsCaptured(
  db: SeedDb,
  payments: readonly SeededCapturedPayment[],
): Promise<void> {
  if (payments.length === 0) return;
  const existing = await db
    .select({ id: schema.domainEvent.aggregateId })
    .from(schema.domainEvent)
    .where(
      and(
        eq(schema.domainEvent.eventType, "payment.captured"),
        inArray(
          schema.domainEvent.aggregateId,
          payments.map((p) => p.id),
        ),
      ),
    );
  const known = new Set(existing.map((row) => row.id));
  const missing = payments.filter((p) => !known.has(p.id));
  if (missing.length > 0)
    await db.insert(schema.domainEvent).values(paymentCapturedEventRows(missing));
}
