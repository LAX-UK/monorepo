import type { Database } from "@auction/db";
import {
  emailOutbox,
  shopAdminAudit,
  shopOrder,
  shopOrderLine,
  shopPayoutLedger,
  shopRefund,
  shopUserProfile,
} from "@auction/db/schema";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  PaymentRefundGateway,
  StripeRefundState,
  SubmitRefundCommand,
  SubmitRefundResult,
} from "../application/ports/payment-refund.gateway.js";
import { ShopApiError } from "../errors/shop-api-error.js";
import {
  completeFixtureOrderPayment,
  createPendingPaymentOrderWithReservedEdition,
  grantLaxSaleAuthority,
  importTestArtwork,
  insertTestMerchandise,
  integrationSuffix,
  requireDefined,
} from "../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../test-support/shop-integration-setup.js";
import { createDrizzleShopUnitOfWork } from "./drizzle-shop-transaction-effects.js";
import { createCancelAfterPossessionHandler } from "./handlers/admin/cancel-after-possession.handler.js";
import { createRequestRefundHandler } from "./handlers/admin/request-refund.handler.js";
import { createRetryRefundHandler } from "./handlers/admin/retry-refund.handler.js";
import { completeRefundFromWebhook } from "./handlers/webhooks/complete-refund.handler.js";
import { createSubmitPendingRefundsRunner } from "./scheduler/submit-pending-refunds.runner.js";

const ITEM_PENCE = 3_000;
const OTHER_ITEM_PENCE = 2_000;
const DELIVERY_PENCE = 1_000;
const ORDER_PENCE = ITEM_PENCE + OTHER_ITEM_PENCE + DELIVERY_PENCE;

describe.skipIf(!hasShopIntegrationDb)("shop refund safety integration", () => {
  let shopPool!: pg.Pool;
  let ownerPool!: pg.Pool;
  let db!: Database;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    db = createShopDb(shopPool);
  });

  afterAll(async () => {
    await Promise.allSettled([ownerPool.end(), shopPool.end()]);
  });

  /**
   * A paid order of two items and a delivery charge, inside its cancellation period, with the
   * first item's payout waiting to be paid.
   */
  async function paidTwoItemOrder(label: string) {
    const suffix = integrationSuffix(label);
    const imported = await importTestArtwork(db, label);
    await grantLaxSaleAuthority(db, imported.artworkId, 1);
    const pending = await createPendingPaymentOrderWithReservedEdition(db, {
      artworkId: imported.artworkId,
      suffix,
      totalPence: ITEM_PENCE,
    });
    await completeFixtureOrderPayment(db, pending, `evt-${suffix}`);
    await db
      .insert(shopUserProfile)
      .values({ identitySubjectId: `subject-${suffix}`, email: `buyer-${suffix}@example.com` })
      .onConflictDoNothing();
    const merchandise = await insertTestMerchandise(db, label);
    await db.insert(shopOrderLine).values({
      orderId: pending.orderId,
      productVariantId: merchandise.variantId,
      unitPricePence: OTHER_ITEM_PENCE,
    });
    await db
      .update(shopOrder)
      .set({
        totalPence: ORDER_PENCE,
        stripePaymentIntentId: `pi_${suffix}`,
        refundPeriodEndsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      .where(eq(shopOrder.id, pending.orderId));
    const [line] = await db
      .select({ id: shopOrderLine.id })
      .from(shopOrderLine)
      .where(
        and(
          eq(shopOrderLine.orderId, pending.orderId),
          eq(shopOrderLine.editionId, pending.editionId),
        ),
      );
    const orderLineId = requireDefined(line?.id, "order line");
    await db.insert(shopPayoutLedger).values({
      orderLineId,
      ownerPartyId: pending.sellerPartyId,
      grossPence: ITEM_PENCE,
      netPence: ITEM_PENCE,
      payoutDueAt: new Date(),
      status: "due",
      source: "order_line",
    });
    return { suffix, orderId: pending.orderId, editionId: pending.editionId, orderLineId };
  }

  const uow = () => createDrizzleShopUnitOfWork(db, "off");
  const actor = "finance-refund-safety-subject";

  async function cancelItem(order: Awaited<ReturnType<typeof paidTwoItemOrder>>) {
    const cancel = createCancelAfterPossessionHandler({ uow: uow() });
    const result = await cancel({
      orderLineId: order.orderLineId,
      editionId: order.editionId,
      actorSubjectId: actor,
      idempotencyKey: `cancel-${order.suffix}`,
    });
    return result.refundId;
  }

  async function refundRow(refundId: string) {
    const [row] = await db.select().from(shopRefund).where(eq(shopRefund.id, refundId));
    return requireDefined(row, "refund");
  }

  async function payoutBlock(orderLineId: string) {
    const [row] = await db
      .select({ blockedReason: shopPayoutLedger.blockedReason })
      .from(shopPayoutLedger)
      .where(eq(shopPayoutLedger.orderLineId, orderLineId));
    return row?.blockedReason ?? null;
  }

  /** A gateway that answers each refund as told and records what it was asked to send. */
  function gatewayAnswering(answers: Record<string, SubmitRefundResult>) {
    const calls: SubmitRefundCommand[] = [];
    const gateway: PaymentRefundGateway = {
      async submitRefund(command) {
        calls.push(command);
        return answers[command.refundId] ?? { ok: true, stripeRefundId: `re_${command.refundId}` };
      },
      async retrieveRefund() {
        return { ok: false, message: "not used" };
      },
    };
    return { gateway, calls };
  }

  async function failTerminally(refundId: string) {
    const { gateway } = gatewayAnswering({
      [refundId]: { ok: false, retryable: false, message: "charge_already_refunded" },
    });
    await createSubmitPendingRefundsRunner(db, gateway)();
  }

  it("cancelling an item refunds it in full and holds the artist's payout", async () => {
    const order = await paidTwoItemOrder("cancel-holds");
    const refundId = await cancelItem(order);
    const refund = await refundRow(refundId);
    expect(refund).toMatchObject({
      amountPence: ITEM_PENCE,
      status: "pending",
      source: "cancellation",
      orderLineId: order.orderLineId,
    });
    expect(await payoutBlock(order.orderLineId)).toBe("cancellation");
  });

  async function cancellationEmails(refundId: string) {
    return db
      .select({
        template: emailOutbox.template,
        vars: emailOutbox.vars,
        to: emailOutbox.toSnapshot,
      })
      .from(emailOutbox)
      .where(eq(emailOutbox.idempotencyKey, `cancellation-confirmed:${refundId}`));
  }

  it("cancelling an item emails the buyer once, with the refund amount", async () => {
    const order = await paidTwoItemOrder("cancel-email");
    const refundId = await cancelItem(order);
    const sent = await cancellationEmails(refundId);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.template).toBe("shop-cancellation-confirmed");
    expect(sent[0]?.to).toBe(`buyer-${order.suffix}@example.com`);
    expect(sent[0]?.vars).toMatchObject({
      orderId: order.orderId,
      amountPence: ITEM_PENCE,
      artworkTitle: "Integration cancel-email",
    });

    // The same command sent again returns the stored result and queues nothing more.
    const again = await cancelItem(order);
    expect(again).toBe(refundId);
    expect(await cancellationEmails(refundId)).toHaveLength(1);
  });

  it("a whole-order refund cannot take the money of a cancelled item whose refund failed", async () => {
    const order = await paidTwoItemOrder("whole-after-failed");
    const refundId = await cancelItem(order);
    await failTerminally(refundId);
    expect((await refundRow(refundId)).status).toBe("failed");

    const requestRefund = createRequestRefundHandler({ uow: uow() });
    // The order holds 60.00, 30.00 of it for the cancelled item: 30.00 is all the rest can take.
    const tooMuch = await requestRefund({
      orderId: order.orderId,
      amountPence: ORDER_PENCE - ITEM_PENCE + 1,
      actorSubjectId: actor,
      idempotencyKey: `whole-too-much-${order.suffix}`,
    }).catch((error: unknown) => error);
    expect(tooMuch).toBeInstanceOf(ShopApiError);
    expect((tooMuch as ShopApiError).code).toBe(SHOP_API_ERROR_CODES.VALIDATION);

    const rest = await requestRefund({
      orderId: order.orderId,
      amountPence: ORDER_PENCE - ITEM_PENCE,
      actorSubjectId: actor,
      idempotencyKey: `whole-rest-${order.suffix}`,
    });
    expect(rest.status).toBe("pending");
  });

  it("refunding a cancelled item again by line is refused while its refund is pending", async () => {
    const order = await paidTwoItemOrder("line-after-cancel");
    await cancelItem(order);
    const requestRefund = createRequestRefundHandler({ uow: uow() });
    const again = await requestRefund({
      orderId: order.orderId,
      orderLineId: order.orderLineId,
      amountPence: 100,
      actorSubjectId: actor,
      idempotencyKey: `line-again-${order.suffix}`,
    }).catch((error: unknown) => error);
    expect(again).toBeInstanceOf(ShopApiError);
    expect((again as ShopApiError).code).toBe(SHOP_API_ERROR_CODES.VALIDATION);
  });

  it("keeps the artist's payout held when a cancellation refund fails for good", async () => {
    const order = await paidTwoItemOrder("payout-held");
    const refundId = await cancelItem(order);
    await failTerminally(refundId);
    const refund = await refundRow(refundId);
    expect(refund.status).toBe("failed");
    expect(refund.lastError).toBe("charge_already_refunded");
    expect(await payoutBlock(order.orderLineId)).toBe("cancellation");
  });

  it("retries a failed refund once, with the same refund so Stripe cannot refund twice", async () => {
    const order = await paidTwoItemOrder("retry");
    const refundId = await cancelItem(order);
    await failTerminally(refundId);

    const retry = createRetryRefundHandler({ uow: uow() });
    const key = `retry-${order.suffix}`;
    const first = await retry({ refundId, actorSubjectId: actor, idempotencyKey: key });
    const replay = await retry({ refundId, actorSubjectId: actor, idempotencyKey: key });
    expect(first).toEqual({ refundId, status: "pending" });
    expect(replay).toEqual(first);

    const queued = await refundRow(refundId);
    expect(queued).toMatchObject({ status: "pending", submitAttempts: 0, lastError: null });
    expect(await payoutBlock(order.orderLineId)).toBe("cancellation");

    const audits = await db
      .select()
      .from(shopAdminAudit)
      .where(and(eq(shopAdminAudit.targetId, refundId), eq(shopAdminAudit.action, "retry_refund")));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorSubjectId: actor, capability: "refund.write" });

    const { gateway, calls } = gatewayAnswering({});
    await createSubmitPendingRefundsRunner(db, gateway)();
    expect(calls.filter((call) => call.refundId === refundId)).toEqual([
      expect.objectContaining({ idempotencyKey: refundId, amountPence: ITEM_PENCE }),
    ]);
    expect((await refundRow(refundId)).stripeRefundId).toBe(`re_${refundId}`);
  });

  it("refuses to retry a refund that has not failed", async () => {
    const order = await paidTwoItemOrder("retry-pending");
    const refundId = await cancelItem(order);
    const retry = createRetryRefundHandler({ uow: uow() });
    const error = await retry({
      refundId,
      actorSubjectId: actor,
      idempotencyKey: `retry-pending-${order.suffix}`,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ShopApiError);
    expect((error as ShopApiError).code).toBe(SHOP_API_ERROR_CODES.CONFLICT);
  });

  it("refuses to retry once another refund already covers the money", async () => {
    const order = await paidTwoItemOrder("retry-covered");
    const refundId = await cancelItem(order);
    await failTerminally(refundId);
    // Staff refunded the same item another way while the first one sat failed. Written directly
    // because the request path would (rightly) refuse it.
    await db.insert(shopRefund).values({
      orderId: order.orderId,
      orderLineId: order.orderLineId,
      amountPence: ITEM_PENCE,
      idempotencyKey: `manual-${order.suffix}`,
      requestedBySubjectId: actor,
      source: "admin",
    });
    const retry = createRetryRefundHandler({ uow: uow() });
    const error = await retry({
      refundId,
      actorSubjectId: actor,
      idempotencyKey: `retry-covered-${order.suffix}`,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ShopApiError);
    expect((error as ShopApiError).code).toBe(SHOP_API_ERROR_CODES.CONFLICT);
    expect((await refundRow(refundId)).status).toBe("failed");
  });

  it("two staff retrying at once queue the refund once", async () => {
    const order = await paidTwoItemOrder("retry-race");
    const refundId = await cancelItem(order);
    await failTerminally(refundId);
    const retry = createRetryRefundHandler({ uow: uow() });
    const results = await Promise.allSettled([
      retry({ refundId, actorSubjectId: actor, idempotencyKey: `race-a-${order.suffix}` }),
      retry({ refundId, actorSubjectId: actor, idempotencyKey: `race-b-${order.suffix}` }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const audits = await db
      .select()
      .from(shopAdminAudit)
      .where(and(eq(shopAdminAudit.targetId, refundId), eq(shopAdminAudit.action, "retry_refund")));
    expect(audits).toHaveLength(1);
  });

  describe("a refund Stripe accepted and then failed", () => {
    /** Sends the refund once, then has Stripe report that refund failed, as its webhook would. */
    async function refundFailedAtStripe(label: string) {
      const order = await paidTwoItemOrder(label);
      const refundId = await cancelItem(order);
      const first = gatewayAnswering({
        [refundId]: { ok: true, stripeRefundId: `re_first_${order.suffix}` },
      });
      await createSubmitPendingRefundsRunner(db, first.gateway)();
      const [orderRow] = await db
        .select({ paymentIntentId: shopOrder.stripePaymentIntentId })
        .from(shopOrder)
        .where(eq(shopOrder.id, order.orderId));
      const paymentIntentId = requireDefined(orderRow?.paymentIntentId, "payment intent");
      const failedEvent = (eventSuffix: string, generation?: number) => ({
        eventId: `evt-fail-${eventSuffix}-${order.suffix}`,
        stripeRefundId: `re_first_${order.suffix}`,
        paymentIntentId,
        amountPence: ITEM_PENCE,
        status: "failed" as const,
        shopRefundId: refundId,
        ...(generation ? { shopRefundGeneration: generation } : {}),
        source: "refund.failed" as const,
      });
      await completeRefundFromWebhook(db, failedEvent("1"), "off");
      expect(await refundRow(refundId)).toMatchObject({
        status: "failed",
        stripeRefundId: `re_first_${order.suffix}`,
      });
      return { order, refundId, failedEvent };
    }

    const stripeSays = (state: StripeRefundState): PaymentRefundGateway => ({
      async submitRefund() {
        throw new Error("the retry itself never sends");
      },
      async retrieveRefund() {
        return { ok: true, state };
      },
    });

    it("sends it again under a new idempotency key instead of leaving it pending forever", async () => {
      const { order, refundId } = await refundFailedAtStripe("p15-resend");
      const retry = createRetryRefundHandler({ uow: uow(), gateway: stripeSays("failed") });
      const key = `retry-${order.suffix}`;
      const first = await retry({ refundId, actorSubjectId: actor, idempotencyKey: key });
      expect(await retry({ refundId, actorSubjectId: actor, idempotencyKey: key })).toEqual(first);

      expect(await refundRow(refundId)).toMatchObject({
        status: "pending",
        stripeRefundId: null,
        submitGeneration: 1,
      });

      const second = gatewayAnswering({
        [refundId]: { ok: true, stripeRefundId: `re_second_${order.suffix}` },
      });
      await createSubmitPendingRefundsRunner(db, second.gateway)();
      expect(second.calls.filter((call) => call.refundId === refundId)).toEqual([
        expect.objectContaining({ idempotencyKey: `${refundId}:retry-1`, generation: 1 }),
      ]);
      expect(await refundRow(refundId)).toMatchObject({
        status: "pending",
        stripeRefundId: `re_second_${order.suffix}`,
      });
    });

    it("ignores a late event about the failed attempt once it has been sent again", async () => {
      const { order, refundId, failedEvent } = await refundFailedAtStripe("p15-stale");
      await createRetryRefundHandler({ uow: uow(), gateway: stripeSays("failed") })({
        refundId,
        actorSubjectId: actor,
        idempotencyKey: `retry-${order.suffix}`,
      });
      expect(await completeRefundFromWebhook(db, failedEvent("late"), "off")).toBe("ignored");
      expect(await refundRow(refundId)).toMatchObject({ status: "pending", stripeRefundId: null });
    });

    it("applies an event about the resent refund that arrives before its Stripe id is linked", async () => {
      const { order, refundId, failedEvent } = await refundFailedAtStripe("p15-early");
      await createRetryRefundHandler({ uow: uow(), gateway: stripeSays("failed") })({
        refundId,
        actorSubjectId: actor,
        idempotencyKey: `retry-${order.suffix}`,
      });
      const early = {
        ...failedEvent("early", 1),
        stripeRefundId: `re_second_${order.suffix}`,
      };
      expect(await completeRefundFromWebhook(db, early, "off")).not.toBe("ignored");
      expect(await refundRow(refundId)).toMatchObject({
        status: "failed",
        stripeRefundId: `re_second_${order.suffix}`,
      });
    });

    it.each<StripeRefundState>(["succeeded", "pending"])(
      "does not send it again when Stripe says it is %s",
      async (state) => {
        const { order, refundId } = await refundFailedAtStripe(`p15-${state}`);
        const error = await createRetryRefundHandler({ uow: uow(), gateway: stripeSays(state) })({
          refundId,
          actorSubjectId: actor,
          idempotencyKey: `retry-${order.suffix}`,
        }).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(ShopApiError);
        expect((error as ShopApiError).code).toBe(SHOP_API_ERROR_CODES.CONFLICT);
        expect(await refundRow(refundId)).toMatchObject({
          status: "failed",
          stripeRefundId: `re_first_${order.suffix}`,
          submitGeneration: 0,
        });
      },
    );

    it("does not send it again when Stripe cannot be asked", async () => {
      const { order, refundId } = await refundFailedAtStripe("p15-unreachable");
      const unreachable: PaymentRefundGateway = {
        ...stripeSays("failed"),
        async retrieveRefund() {
          return { ok: false, message: "network" };
        },
      };
      const error = await createRetryRefundHandler({ uow: uow(), gateway: unreachable })({
        refundId,
        actorSubjectId: actor,
        idempotencyKey: `retry-${order.suffix}`,
      }).catch((caught: unknown) => caught);
      expect((error as ShopApiError).code).toBe(SHOP_API_ERROR_CODES.CONFLICT);
      expect((await refundRow(refundId)).status).toBe("failed");
    });
  });
});
