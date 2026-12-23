import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { marketingEventOutbox } from "@auction/db/schema";
import type { MarketingEvent } from "@auction/types";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleMarketingEventOutboxRepository } from "./drizzle-marketing-event-outbox.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const CAPTURED = Date.UTC(2026, 11, 10, 9, 0) / 1000;

describe.skipIf(!HAS_DB)(
  "marketing event outbox: skip pending carried events (integration)",
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const outbox = new DrizzleMarketingEventOutboxRepository(db);
    const eventIds: string[] = [];

    const event = (
      userId: string,
      consent: MarketingEvent["consent"],
      overrides: Partial<MarketingEvent> = {},
    ): MarketingEvent => {
      const eventId = `payment_captured_${randomUUID()}`;
      eventIds.push(eventId);
      return {
        name: "Purchase",
        eventId,
        eventTime: CAPTURED,
        actionSource: "system_generated",
        userIdOrAnon: { kind: "user", userId },
        consent,
        customData: { lotId: "lot-1", paymentId: "pay-1", valueMinor: 100, currencyCode: "GBP" },
        ...overrides,
      } as MarketingEvent;
    };
    const carried = (capturedAt: number): MarketingEvent["consent"] => ({
      marketing: true,
      analytics: false,
      basis: "consent",
      source: "carried",
      capturedAt,
    });
    const stateOf = async (e: MarketingEvent) => {
      const [row] = await db
        .select({ state: marketingEventOutbox.state, lastError: marketingEventOutbox.lastError })
        .from(marketingEventOutbox)
        .where(eq(marketingEventOutbox.eventId, e.eventId));
      return row;
    };

    afterAll(async () => {
      if (eventIds.length === 0) return;
      await db.delete(marketingEventOutbox).where(inArray(marketingEventOutbox.eventId, eventIds));
    });

    it("skips only the person's pending carried events captured at or before the withdrawal", async () => {
      const subject = `outbox-${randomUUID()}`;
      const other = `outbox-${randomUUID()}`;
      const mine = event(subject, carried(CAPTURED - 60));
      const sameSecond = event(subject, carried(CAPTURED));
      const newerYes = event(subject, carried(CAPTURED + 60));
      const request = event(subject, { marketing: true, analytics: true, basis: "consent" });
      const someoneElse = event(other, carried(CAPTURED - 60));
      const alreadyClaimed = event(subject, carried(CAPTURED - 60));
      const alreadySent = event(subject, carried(CAPTURED - 60));
      for (const e of [
        mine,
        sameSecond,
        newerYes,
        request,
        someoneElse,
        alreadyClaimed,
        alreadySent,
      ]) {
        await outbox.append(e);
      }
      await db
        .update(marketingEventOutbox)
        .set({ state: "claimed" })
        .where(eq(marketingEventOutbox.eventId, alreadyClaimed.eventId));
      await db
        .update(marketingEventOutbox)
        .set({ state: "sent" })
        .where(eq(marketingEventOutbox.eventId, alreadySent.eventId));

      const skipped = await outbox.skipPendingCarriedFor(
        subject,
        new Date(CAPTURED * 1000),
        "consent_withdrawn",
      );

      expect(skipped).toBe(2);
      expect(await stateOf(mine)).toEqual({ state: "skipped", lastError: "consent_withdrawn" });
      expect(await stateOf(sameSecond)).toEqual({
        state: "skipped",
        lastError: "consent_withdrawn",
      });
      expect((await stateOf(newerYes))?.state).toBe("pending");
      expect((await stateOf(request))?.state).toBe("pending");
      expect((await stateOf(someoneElse))?.state).toBe("pending");
      expect((await stateOf(alreadyClaimed))?.state).toBe("claimed");
      expect((await stateOf(alreadySent))?.state).toBe("sent");
    });

    it("is safe to repeat and, inside a rolled-back transaction, changes nothing", async () => {
      const subject = `outbox-${randomUUID()}`;
      const e = event(subject, carried(CAPTURED - 60));
      await outbox.append(e);

      await expect(
        db.transaction(async (tx) => {
          expect(
            await outbox.skipPendingCarriedFor(
              subject,
              new Date(CAPTURED * 1000),
              "consent_withdrawn",
              tx,
            ),
          ).toBe(1);
          throw new Error("roll back");
        }),
      ).rejects.toThrow("roll back");
      expect((await stateOf(e))?.state).toBe("pending");

      expect(
        await outbox.skipPendingCarriedFor(subject, new Date(CAPTURED * 1000), "consent_withdrawn"),
      ).toBe(1);
      expect(
        await outbox.skipPendingCarriedFor(subject, new Date(CAPTURED * 1000), "consent_withdrawn"),
      ).toBe(0);
    });
  },
);
