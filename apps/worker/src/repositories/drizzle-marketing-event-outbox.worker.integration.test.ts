import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { marketingEventOutbox } from "@auction/db/schema";
import type { MarketingEvent } from "@auction/types";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleMarketingEventOutboxWorker } from "./drizzle-marketing-event-outbox.worker.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)(
  "marketing event outbox worker: a row skipped while claimed stays skipped (integration)",
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const worker = new DrizzleMarketingEventOutboxWorker(db);
    const eventIds: string[] = [];

    const claimedEvent = async (): Promise<MarketingEvent> => {
      const eventId = `payment_captured_${randomUUID()}`;
      eventIds.push(eventId);
      const event = {
        name: "Purchase",
        eventId,
        eventTime: 1_700_000_000,
        actionSource: "system_generated",
        userIdOrAnon: { kind: "user", userId: "u1" },
        consent: { marketing: true, analytics: false, basis: "consent", source: "carried" },
        customData: { valueMinor: 1, currencyCode: "GBP" },
      } as unknown as MarketingEvent;
      await db
        .insert(marketingEventOutbox)
        .values({ eventId, name: "Purchase", payload: event, state: "pending" });
      expect(await worker.claimSingle(eventId)).toBe(true);
      return event;
    };
    /** What the API's withdrawal does to a claimed row. */
    const withdraw = (e: MarketingEvent) =>
      db
        .update(marketingEventOutbox)
        .set({ state: "skipped", lastError: "consent_withdrawn", claimedAt: null })
        .where(eq(marketingEventOutbox.eventId, e.eventId));
    const stateOf = async (e: MarketingEvent) => {
      const [row] = await db
        .select({ state: marketingEventOutbox.state })
        .from(marketingEventOutbox)
        .where(eq(marketingEventOutbox.eventId, e.eventId));
      return row?.state;
    };

    afterAll(async () => {
      if (eventIds.length === 0) return;
      await db.delete(marketingEventOutbox).where(inArray(marketingEventOutbox.eventId, eventIds));
    });

    it("reports whether the row is still claimed", async () => {
      const e = await claimedEvent();
      expect(await worker.isClaimed(e.eventId)).toBe(true);
      await withdraw(e);
      expect(await worker.isClaimed(e.eventId)).toBe(false);
    });

    it("does not move the row back to pending when a retryable failure is written", async () => {
      const e = await claimedEvent();
      await withdraw(e);
      const outcome = await worker.applyPublishOutcome(e, {
        status: "failed",
        retryable: true,
        error: "meta 500",
      } as never);
      expect(outcome).toBeNull();
      expect(await stateOf(e)).toBe("skipped");
      expect(await worker.claimSingle(e.eventId)).toBe(false);
    });

    it("does not overwrite a skipped row with a sent write", async () => {
      const e = await claimedEvent();
      await withdraw(e);
      await worker.applyPublishOutcome(e, { status: "sent", vendor: "meta_capi" } as never);
      expect(await stateOf(e)).toBe("skipped");
    });

    it("does not fail or reopen the row on a permanent failure either", async () => {
      const e = await claimedEvent();
      await withdraw(e);
      await worker.applyPublishOutcome(e, {
        status: "failed",
        retryable: false,
        error: "bad",
      } as never);
      expect(await stateOf(e)).toBe("skipped");
    });

    it("still retries a row that was not withdrawn", async () => {
      const e = await claimedEvent();
      const outcome = await worker.applyPublishOutcome(e, {
        status: "failed",
        retryable: true,
        error: "meta 500",
      } as never);
      expect(outcome).toMatchObject({ shouldRetry: true });
      expect(await stateOf(e)).toBe("pending");
    });

    it("leaves a skipped row skipped when stale claims are reset", async () => {
      const e = await claimedEvent();
      await db
        .update(marketingEventOutbox)
        .set({ claimedAt: new Date(Date.now() - 60 * 60_000) })
        .where(eq(marketingEventOutbox.eventId, e.eventId));
      await withdraw(e);
      await worker.claimStuckBatch(1);
      expect(await stateOf(e)).toBe("skipped");
    });
  },
);
