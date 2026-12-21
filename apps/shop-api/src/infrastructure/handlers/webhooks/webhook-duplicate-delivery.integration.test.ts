import type { Database } from "@auction/db";
import {
  shopDispute,
  shopOrder,
  shopOrderLine,
  shopPayoutLedger,
  shopProcessedPaymentEvent,
  shopRefund,
} from "@auction/db/schema";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ShopNotificationPublisher } from "../../../application/ports/shop-notification.publisher.js";
import type {
  StripeDisputeOutcome,
  StripeMoneyWebhookOutcome,
} from "../../../application/ports/stripe-money-webhook.types.js";
import { claimIsBlockedOnLock } from "../../../test-support/claim-lock-wait.js";
import { setupShopCheckout } from "../../../test-support/shop-checkout-harness.js";
import { insertTestOwnerParty, requireDefined } from "../../../test-support/shop-fixtures.js";
import {
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../../../test-support/shop-integration-setup.js";
import { payoutHasNoOpenDispute } from "../../payout-dispute-guard.js";
import { completeRefundFromWebhook } from "./complete-refund.handler.js";
import { handleStripeDisputeWebhook } from "./stripe-dispute.handler.js";

const CLAIMS_TABLE = "shop_processed_payment_event";

type Paid = { db: Database; paymentIntentId: string; eventId: string };

/** One Stripe money webhook handler, and how to see the effect it stores. */
type HandlerCase = {
  name: string;
  /** The notification the handler queues inside its transaction, after claiming the event. */
  queuesWith: "queueRefundIssued" | "queueCheckoutOpsAlert";
  deliver(paid: Paid, notifications: ShopNotificationPublisher): Promise<StripeMoneyWebhookOutcome>;
  /** How many rows of the effect are stored for this delivery. */
  storedEffects(paid: Paid): Promise<number>;
};

const CASES: HandlerCase[] = [
  {
    name: "refund webhook",
    queuesWith: "queueRefundIssued",
    deliver: ({ db, paymentIntentId, eventId }, notifications) =>
      completeRefundFromWebhook(
        db,
        {
          eventId,
          stripeRefundId: `re_${eventId}`,
          paymentIntentId,
          amountPence: 100,
          status: "succeeded",
          source: "refund.created",
        },
        "off",
        { notifications },
      ),
    storedEffects: async ({ db, eventId }) =>
      (
        await db
          .select()
          .from(shopRefund)
          .where(eq(shopRefund.stripeRefundId, `re_${eventId}`))
      ).length,
  },
  {
    name: "dispute webhook",
    queuesWith: "queueCheckoutOpsAlert",
    deliver: ({ db, paymentIntentId, eventId }, notifications) =>
      handleStripeDisputeWebhook(
        db,
        {
          eventId,
          stripeDisputeId: `dp_${eventId}`,
          paymentIntentId,
          amountPence: 100,
          status: "opened",
        },
        { domainEventMode: "off", notifications, opsAlertEmail: "ops@example.test" },
      ),
    storedEffects: async ({ db, eventId }) =>
      (
        await db
          .select()
          .from(shopDispute)
          .where(eq(shopDispute.stripeDisputeId, `dp_${eventId}`))
      ).length,
  },
];

/** A notification queue that holds the first delivery open until released, then fails it or not. */
function heldOpen(method: HandlerCase["queuesWith"], afterRelease: "fail" | "pass") {
  let release!: () => void;
  let reached!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const firstReachedQueue = new Promise<void>((resolve) => {
    reached = resolve;
  });
  let calls = 0;
  const queue = vi.fn(async () => {
    calls += 1;
    if (calls > 1) return;
    reached();
    await released;
    if (afterRelease === "fail") throw new Error("notification queue unavailable");
  });
  return {
    notifications: { [method]: queue } as unknown as ShopNotificationPublisher,
    release,
    firstReachedQueue,
  };
}

describe.skipIf(!hasShopIntegrationDb)(
  "the same Stripe money webhook delivered twice at once (integration)",
  () => {
    let ownerPool!: pg.Pool;
    let shopPool!: pg.Pool;

    beforeAll(async () => {
      ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    });

    afterAll(async () => {
      await Promise.allSettled([ownerPool.end(), shopPool.end()]);
    });

    /** An order that Stripe has a payment for, and an event id no other test shares. */
    async function paidOrder(label: string): Promise<Paid> {
      const { db, checkout } = await setupShopCheckout(shopPool, label);
      const created = await checkout("buyer");
      const paymentIntentId = `pi_${label}_${created.orderId}`;
      await db
        .update(shopOrder)
        .set({ stripePaymentIntentId: paymentIntentId })
        .where(eq(shopOrder.id, created.orderId));
      return { db, paymentIntentId, eventId: `evt_${label}_${created.orderId}` };
    }

    const claims = ({ db, eventId }: Paid) =>
      db
        .select()
        .from(shopProcessedPaymentEvent)
        .where(eq(shopProcessedPaymentEvent.eventId, eventId));

    describe("dispute closings and the payout guard", () => {
      const opsOptions = { domainEventMode: "off" as const };

      /** A payout line on a paid order, and a way to deliver dispute events for it. */
      async function disputedOrder(label: string) {
        const paid = await paidOrder(label);
        const { db } = paid;
        const [order] = await db
          .select({ id: shopOrder.id })
          .from(shopOrder)
          .where(eq(shopOrder.stripePaymentIntentId, paid.paymentIntentId));
        const orderId = requireDefined(order?.id, "order");
        const [line] = await db
          .select({ id: shopOrderLine.id })
          .from(shopOrderLine)
          .where(eq(shopOrderLine.orderId, orderId))
          .limit(1);
        const lineId = requireDefined(line?.id, "order line");
        const ownerPartyId = await insertTestOwnerParty(db, {
          identitySubjectId: `payee-${label}-${orderId}`,
        });
        // No blocked reason: the guard, not the ledger column, must hold the money.
        await db.insert(shopPayoutLedger).values({
          orderLineId: lineId,
          ownerPartyId,
          grossPence: 8_000,
          deductionsPence: 2_000,
          netPence: 6_000,
          payoutDueAt: new Date("2000-01-01T00:00:00Z"),
          status: "due",
          source: "order_line",
        });
        const disputeId = `dp_${label}_${orderId}`;
        let n = 0;
        const send = (
          status: "opened" | "closed",
          outcome?: StripeDisputeOutcome,
          extra: Partial<{ eventId: string }> = {},
        ) =>
          handleStripeDisputeWebhook(
            db,
            {
              eventId: extra.eventId ?? `${paid.eventId}_${++n}`,
              stripeDisputeId: disputeId,
              paymentIntentId: paid.paymentIntentId,
              amountPence: 100,
              status,
              ...(outcome ? { outcome } : {}),
            },
            opsOptions,
          );
        const released = async () =>
          (
            await db
              .select({ id: shopPayoutLedger.id })
              .from(shopPayoutLedger)
              .where(and(eq(shopPayoutLedger.orderLineId, lineId), payoutHasNoOpenDispute(db)))
          ).length === 1;
        const row = async () => {
          const [r] = await db
            .select({ status: shopDispute.status, closedAt: shopDispute.closedAt })
            .from(shopDispute)
            .where(eq(shopDispute.stripeDisputeId, disputeId));
          return r;
        };
        const blockedReason = async () =>
          (
            await db
              .select({ b: shopPayoutLedger.blockedReason })
              .from(shopPayoutLedger)
              .where(eq(shopPayoutLedger.orderLineId, lineId))
          )[0]?.b;
        const payoutStatus = async () =>
          (
            await db
              .select({ s: shopPayoutLedger.status })
              .from(shopPayoutLedger)
              .where(eq(shopPayoutLedger.orderLineId, lineId))
          )[0]?.s;
        return { send, released, row, blockedReason, payoutStatus };
      }

      it("holds the payout while a dispute is open", async () => {
        const d = await disputedOrder("guard-open");
        await d.send("opened");
        expect(await d.released()).toBe(false);
        expect(await d.blockedReason()).toBe("dispute");
      });

      it.each([["won"], ["withdrawn"]] as const)(
        "releases the payout when closed as %s",
        async (o) => {
          const d = await disputedOrder(`guard-${o}`);
          await d.send("opened");
          await d.send("closed", o);
          expect(await d.released()).toBe(true);
          expect(await d.blockedReason()).toBeNull();
        },
      );

      it.each([
        ["review", "review" as const],
        ["no outcome", undefined],
      ])("keeps the payout held when closed with %s", async (label, outcome) => {
        const d = await disputedOrder(`guard-hold-${label.replace(" ", "-")}`);
        await d.send("opened");
        await d.send("closed", outcome);
        expect(await d.released()).toBe(false);
        const row = await d.row();
        expect(row?.status).toBe("opened");
        expect(row?.closedAt).not.toBeNull();
      });

      it("cancels the unpaid payout when the dispute is lost", async () => {
        const d = await disputedOrder("guard-lost");
        await d.send("opened");
        await d.send("closed", "lost");
        expect((await d.row())?.status).toBe("lost");
        expect(await d.payoutStatus()).toBe("cancelled");
        expect(await d.blockedReason()).toBe("dispute_lost");
      });

      it("a close that arrives before the create leaves no hold, and the create cannot reopen it", async () => {
        const d = await disputedOrder("guard-close-first");
        await d.send("closed", "withdrawn");
        expect((await d.row())?.status).toBe("closed");
        expect(await d.released()).toBe(true);
        expect(await d.send("opened")).toBe("ignored");
        expect((await d.row())?.status).toBe("closed");
        expect(await d.released()).toBe(true);
        expect(await d.blockedReason()).toBeNull();
      });

      it("ignores a late update after the dispute closed, so nothing blocks again", async () => {
        const d = await disputedOrder("guard-late-update");
        await d.send("opened");
        await d.send("closed", "withdrawn");
        expect(await d.send("opened")).toBe("ignored");
        expect(await d.released()).toBe(true);
        expect(await d.blockedReason()).toBeNull();
      });

      it("ends with no hold when the create and the close arrive at the same time", async () => {
        const d = await disputedOrder("guard-concurrent");
        await Promise.all([d.send("opened"), d.send("closed", "withdrawn")]);
        expect((await d.row())?.status).toBe("closed");
        expect(await d.released()).toBe(true);
        expect(await d.blockedReason()).toBeNull();
      });
    });

    describe.each(CASES)("$name", (handler) => {
      it("makes the second delivery wait, and stores the effect itself when the first fails", async () => {
        const paid = await paidOrder(`${handler.queuesWith}-fails`);
        const held = heldOpen(handler.queuesWith, "fail");

        const first = handler.deliver(paid, held.notifications).then(
          () => null,
          (error: unknown) => error,
        );
        await held.firstReachedQueue;
        const second = handler.deliver(paid, held.notifications);

        // The first has claimed the event but not committed: the second must be waiting on that
        // claim, and must not answer "duplicate" for work that is not stored.
        expect(await claimIsBlockedOnLock(ownerPool, CLAIMS_TABLE)).toBe(true);
        expect(await handler.storedEffects(paid)).toBe(0);
        held.release();
        expect(await first).toEqual(new Error("notification queue unavailable"));

        expect(await second).toBe("processed");
        expect(await handler.storedEffects(paid)).toBe(1);
        expect(await claims(paid)).toHaveLength(1);
      });

      it("answers the second delivery as a duplicate only once the first has committed", async () => {
        const paid = await paidOrder(`${handler.queuesWith}-commits`);
        const held = heldOpen(handler.queuesWith, "pass");

        const first = handler.deliver(paid, held.notifications);
        await held.firstReachedQueue;
        const second = handler.deliver(paid, held.notifications);
        expect(await claimIsBlockedOnLock(ownerPool, CLAIMS_TABLE)).toBe(true);
        held.release();

        expect(await first).toBe("processed");
        expect(await second).toBe("duplicate");
        expect(await handler.storedEffects(paid)).toBe(1);
        expect(await claims(paid)).toHaveLength(1);
      });
    });
  },
);
