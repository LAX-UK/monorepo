import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { domainEvent } from "@auction/db/schema";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleInvoiceRefusalRecorder } from "./drizzle-invoice-refusal.recorder.js";

const OWNER_URL = process.env.DATABASE_URL;

/** The refusal event is written once per lot, hammer and ceiling, however often the job runs. */
describe.skipIf(!OWNER_URL)(
  "DrizzleInvoiceRefusalRecorder (integration)",
  { timeout: 30_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const db = createDb(OWNER_URL!);
    const lotId = randomUUID();
    const otherLotId = randomUUID();
    const recorder = new DrizzleInvoiceRefusalRecorder(db, "apps/worker");
    const input = {
      lotId,
      hammer: "100000000.01",
      ceiling: "100000000.00",
      buyerLegalEntityId: null,
    };

    const events = (id: string) =>
      db
        .select()
        .from(domainEvent)
        .where(
          and(
            eq(domainEvent.aggregateId, id),
            eq(domainEvent.eventType, "bid.invoice_refused_above_ceiling"),
          ),
        );

    afterAll(async () => {
      await db.delete(domainEvent).where(eq(domainEvent.aggregateId, lotId));
      await db.delete(domainEvent).where(eq(domainEvent.aggregateId, otherLotId));
    });

    it("writes the event once and nothing on a re-run, even run together", async () => {
      const runs = await Promise.all([
        recorder.recordAboveCeiling(input),
        recorder.recordAboveCeiling(input),
        recorder.recordAboveCeiling(input),
      ]);
      expect(runs.filter(Boolean)).toHaveLength(1);
      expect(await recorder.recordAboveCeiling(input)).toBe(false);

      const rows = await events(lotId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        aggregateType: "lot",
        producer: "apps/worker",
        payload: { lot_id: lotId, hammer: "100000000.01", ceiling: "100000000.00" },
      });
    });

    it("writes a new event when the ceiling changes and the hammer is still above it", async () => {
      expect(await recorder.recordAboveCeiling({ ...input, ceiling: "50000000.00" })).toBe(true);
      expect(await events(lotId)).toHaveLength(2);
    });

    it("keeps each lot's event apart", async () => {
      expect(await recorder.recordAboveCeiling({ ...input, lotId: otherLotId })).toBe(true);
      expect(await events(otherLotId)).toHaveLength(1);
    });
  },
);
