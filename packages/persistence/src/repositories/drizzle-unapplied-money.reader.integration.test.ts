import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { domainEvent } from "@auction/db/schema";
import {
  UNAPPLIED_MONEY_EVENT,
  UNAPPLIED_MONEY_REFUND_SEEN_EVENT,
  UNAPPLIED_MONEY_RESOLVED_EVENT,
  unappliedMoneyPayload,
} from "@auction/domain";
import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleAdminWorkItemsReader } from "./drizzle-admin-work-items.reader.js";
import { DrizzleUnappliedMoneyReader } from "./drizzle-unapplied-money.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("unapplied money reader (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleUnappliedMoneyReader(db);
  const run = randomUUID().slice(0, 8);
  const pi = (n: string) => `pi_unapplied_${run}_${n}`;

  afterAll(async () => {
    await db.delete(domainEvent).where(like(domainEvent.aggregateId, `%${run}%`));
  });

  const received = (
    n: string,
    paymentId: string | null,
    possibleGroup?: { id: string; status: "open" | "processing" | "paid" },
  ) => {
    const payload = unappliedMoneyPayload({
      ...(possibleGroup ? { possibleGroup } : {}),
      reason: "invoice_already_paid",
      paymentId,
      paymentGroupId: null,
      stripePaymentIntentId: pi(n),
      stripeChargeId: `ch_unapplied_${run}_${n}`,
      stripeCustomerId: null,
      amountCents: 50_000,
      currency: "gbp",
    });
    return {
      aggregateType: "payment",
      aggregateId: paymentId ?? `grp-${run}-${n}`,
      eventType: UNAPPLIED_MONEY_EVENT,
      payload,
      producer: "integration-test",
    };
  };

  it("an open task is found by key and by charge, and shows in finance's inbox", async () => {
    const paymentId = `${randomUUID().slice(0, 28)}${run}`;
    await db.insert(domainEvent).values([received("open", paymentId)]);

    expect(await reader.exists(`invoice_already_paid:${pi("open")}`)).toBe(true);
    expect(await reader.exists(`invoice_already_paid:${pi("never")}`)).toBe(false);
    const byCharge = await reader.listOpenByChargeId(`ch_unapplied_${run}_open`);
    expect(byCharge.map((m) => m.dedupeKey)).toEqual([`invoice_already_paid:${pi("open")}`]);

    const items = await new DrizzleAdminWorkItemsReader(db).listUnappliedMoney(200);
    const mine = items.find((i) => i.sourceId === `invoice_already_paid:${pi("open")}`);
    expect(mine).toMatchObject({
      kind: "payment_money_unapplied",
      domain: "finance",
      href: `/admin/payments?payment=${paymentId}`,
      subtitle: "Invoice already paid · £500.00",
    });
  });

  it("puts the possible payment in the inbox hint, worded by its state, and no hint without one", async () => {
    const group = { id: "abcdef12-0000-4000-8000-000000000000", status: "paid" as const };
    await db.insert(domainEvent).values([received("hint", null, group), received("nohint", null)]);

    const items = await new DrizzleAdminWorkItemsReader(db).listUnappliedMoney(200);
    const hint = items.find((i) => i.sourceId === `invoice_already_paid:${pi("hint")}`)?.hint;
    const none = items.find((i) => i.sourceId === `invoice_already_paid:${pi("nohint")}`)?.hint;
    expect(hint).toBe("Possible overpayment of payment PG-ABCDEF12. Check before acting.");
    expect(none ?? null).toBeNull();
  });

  it("a resolved task leaves the inbox but is still known, so it is never raised again", async () => {
    const event = received("done", null);
    await db.insert(domainEvent).values([
      event,
      {
        aggregateType: "payment_group",
        aggregateId: event.aggregateId,
        eventType: UNAPPLIED_MONEY_RESOLVED_EVENT,
        payload: {
          dedupeKey: event.payload.dedupeKey,
          stripeChargeId: event.payload.stripeChargeId,
        },
        producer: "integration-test",
      },
    ]);
    expect(await reader.exists(event.payload.dedupeKey)).toBe(true);
    const open = await reader.listOpen({ limit: 500 });
    expect(open.some((m) => m.dedupeKey === event.payload.dedupeKey)).toBe(false);
    expect(await reader.listOpenByChargeId(`ch_unapplied_${run}_done`)).toEqual([]);
  });

  it("lists open balance tasks of one currency, in the caller's transaction", async () => {
    const customer = `cus_${run}_cur`;
    const balance = (currency: string) =>
      unappliedMoneyPayload({
        reason: "customer_balance_unapplied",
        paymentId: null,
        paymentGroupId: null,
        stripePaymentIntentId: null,
        stripeChargeId: null,
        stripeCustomerId: customer,
        stripeEventId: `evt_${run}_${currency}`,
        amountCents: 10_000,
        currency,
      });
    const rows = ["gbp", "eur"].map((currency) => ({
      aggregateType: "payment_group",
      aggregateId: `grp-${run}-${currency}`,
      eventType: UNAPPLIED_MONEY_EVENT,
      payload: balance(currency),
      producer: "integration-test",
    }));
    await db.insert(domainEvent).values(rows);
    await db.transaction(async (tx) => {
      const t = tx as unknown as Database;
      const gbp = await reader.listOpen(
        { stripeCustomerId: customer, currency: "gbp", limit: 10 },
        t,
      );
      const eur = await reader.listOpen(
        { stripeCustomerId: customer, currency: "EUR", limit: 10 },
        t,
      );
      expect(gbp.map((m) => m.currency)).toEqual(["GBP"]);
      expect(eur.map((m) => m.currency)).toEqual(["EUR"]);
    });
  });

  it("knows a charge was unapplied by its payment intent when the task has no charge id", async () => {
    const payload = unappliedMoneyPayload({
      reason: "invoice_already_paid",
      paymentId: null,
      paymentGroupId: null,
      stripePaymentIntentId: pi("intent-only"),
      stripeChargeId: null,
      stripeCustomerId: null,
      amountCents: 50_000,
      currency: "gbp",
    });
    await db.insert(domainEvent).values({
      aggregateType: "payment",
      aggregateId: `grp-${run}-intent-only`,
      eventType: UNAPPLIED_MONEY_EVENT,
      payload,
      producer: "integration-test",
    });
    const charge = `ch_unapplied_${run}_intent-only`;
    expect(
      await reader.wasEverUnapplied({ chargeId: charge, paymentIntentId: pi("intent-only") }),
    ).toBe(true);
    expect(await reader.wasEverUnapplied({ chargeId: charge, paymentIntentId: null })).toBe(false);
    expect(await reader.wasEverUnapplied({ chargeId: charge, paymentIntentId: pi("other") })).toBe(
      false,
    );
    // By charge id, as before.
    await db.insert(domainEvent).values(received("by-charge", null));
    expect(
      await reader.wasEverUnapplied({
        chargeId: `ch_unapplied_${run}_by-charge`,
        paymentIntentId: null,
      }),
    ).toBe(true);
  });

  it("reads the latest report of a refund under a task's key: what is back, what is pending, and none for a key never reported", async () => {
    const key = `invoice_cancelled:${pi("seen")}`;
    const aggregateId = `pay-${run}-seen`;
    const report = (figures: { refundedPence: number; unsettledPence: number }) =>
      db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId,
        eventType: UNAPPLIED_MONEY_REFUND_SEEN_EVENT,
        payload: { dedupeKey: key, stripeChargeId: `ch_${run}`, ...figures },
        producer: "integration-test",
      });
    expect(await reader.latestRefundSeen(key)).toBeNull();
    await report({ refundedPence: 0, unsettledPence: 50_000 });
    expect(await reader.latestRefundSeen(key)).toEqual({
      refundedPence: 0,
      unsettledPence: 50_000,
    });
    // The refund then failed: the latest report says nothing is back and nothing is pending.
    await report({ refundedPence: 0, unsettledPence: 0 });
    expect(await reader.latestRefundSeen(key)).toEqual({ refundedPence: 0, unsettledPence: 0 });
    await report({ refundedPence: 20_000, unsettledPence: 0 });
    expect(await reader.latestRefundSeen(key)).toEqual({
      refundedPence: 20_000,
      unsettledPence: 0,
    });
    expect(await reader.latestRefundSeen(`${key}:other`)).toBeNull();
  });
});
