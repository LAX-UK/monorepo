import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { marketingEventOutbox } from "@auction/db/schema";
import type { MarketingEvent } from "@auction/types";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleMarketingEventOutboxRepository } from "./drizzle-marketing-event-outbox.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const CAPTURED = Date.UTC(2026, 11, 10, 9, 0) / 1000;

describe.skipIf(!HAS_DB)("marketing event outbox: skip unsent carried events (integration)", () => {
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

  it("skips every unsent carried event of the person, whatever the age of its consent, and nothing else", async () => {
    const subject = `outbox-${randomUUID()}`;
    const other = `outbox-${randomUUID()}`;
    const mine = event(subject, carried(CAPTURED - 60));
    // Another browser's choice, made after the withdrawal's own: still skipped (over-skipping is safe).
    const otherBrowserNewer = event(subject, carried(CAPTURED + 3600));
    const request = event(subject, { marketing: true, analytics: true, basis: "consent" });
    const someoneElse = event(other, carried(CAPTURED - 60));
    const claimed = event(subject, carried(CAPTURED - 60));
    const alreadySent = event(subject, carried(CAPTURED - 60));
    const alreadyFailed = event(subject, carried(CAPTURED - 60));
    for (const e of [
      mine,
      otherBrowserNewer,
      request,
      someoneElse,
      claimed,
      alreadySent,
      alreadyFailed,
    ]) {
      await outbox.append(e);
    }
    for (const [e, state] of [
      [claimed, "claimed"],
      [alreadySent, "sent"],
      [alreadyFailed, "failed"],
    ] as const) {
      await db
        .update(marketingEventOutbox)
        .set({ state })
        .where(eq(marketingEventOutbox.eventId, e.eventId));
    }

    const skipped = await outbox.skipUnsentCarriedFor(subject, "consent_withdrawn");

    expect(skipped).toBe(3);
    for (const e of [mine, otherBrowserNewer, claimed]) {
      expect(await stateOf(e)).toEqual({ state: "skipped", lastError: "consent_withdrawn" });
    }
    expect((await stateOf(request))?.state).toBe("pending");
    expect((await stateOf(someoneElse))?.state).toBe("pending");
    expect((await stateOf(alreadySent))?.state).toBe("sent");
    expect((await stateOf(alreadyFailed))?.state).toBe("failed");
  });

  it("is safe to repeat and, inside a rolled-back transaction, changes nothing", async () => {
    const subject = `outbox-${randomUUID()}`;
    const e = event(subject, carried(CAPTURED - 60));
    await outbox.append(e);

    await expect(
      db.transaction(async (tx) => {
        expect(await outbox.skipUnsentCarriedFor(subject, "consent_withdrawn", tx)).toBe(1);
        throw new Error("roll back");
      }),
    ).rejects.toThrow("roll back");
    expect((await stateOf(e))?.state).toBe("pending");

    expect(await outbox.skipUnsentCarriedFor(subject, "consent_withdrawn")).toBe(1);
    expect(await outbox.skipUnsentCarriedFor(subject, "consent_withdrawn")).toBe(0);
  });
});
