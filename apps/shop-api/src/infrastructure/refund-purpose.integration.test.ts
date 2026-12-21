import type { Database } from "@auction/db";
import { shopAdminAudit, shopOrder, shopRefund } from "@auction/db/schema";
import {
  REFUND_PURPOSE_REQUIRED_MESSAGE,
  REFUND_REPLACEMENT_ALREADY_USED_MESSAGE,
} from "@auction/shop-contracts";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DELIVERY_PENCE,
  ITEM_PENCE,
  type RefundWorld,
  createRefundWorld,
} from "../test-support/refund-world.js";
import { requireDefined } from "../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../test-support/shop-integration-setup.js";
import { createDrizzleAdminDetailReaders } from "./drizzle-admin-detail.repository.js";
import { createDrizzleShopUnitOfWork } from "./drizzle-shop-transaction-effects.js";
import { createMarkRefundReplacedHandler } from "./handlers/admin/mark-refund-replaced.handler.js";
import {
  type RequestRefundCommand,
  createRequestRefundHandler,
} from "./handlers/admin/request-refund.handler.js";
import { completeRefundFromWebhook } from "./handlers/webhooks/complete-refund.handler.js";

const ACTOR = "staff-refund-purpose-test";

describe.skipIf(!hasShopIntegrationDb)("what a refund is for, and replacing a failed one", () => {
  let ownerPool!: pg.Pool;
  let shopPool!: pg.Pool;
  let db!: Database;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    db = createShopDb(shopPool);
  });

  afterAll(async () => {
    await Promise.allSettled([ownerPool.end(), shopPool.end()]);
  });

  const uow = () => createDrizzleShopUnitOfWork(db, "off");

  async function request(
    world: RefundWorld,
    input: Partial<RequestRefundCommand> & { amountPence: number },
  ) {
    const result = await createRequestRefundHandler({ uow: uow() })({
      orderId: world.orderId,
      actorSubjectId: ACTOR,
      idempotencyKey: `req-${world.nextEventId()}`,
      ...input,
    });
    // Sent to Stripe already, so the submission job leaves it alone during other tests.
    await db
      .update(shopRefund)
      .set({ stripeRefundId: `re_${result.refundId}`, submittedAt: new Date() })
      .where(eq(shopRefund.id, result.refundId));
    return result.refundId;
  }

  async function stripe(
    world: RefundWorld,
    refundId: string,
    status: "succeeded" | "failed" | "cancelled",
  ) {
    const refund = await world.refund(refundId);
    return completeRefundFromWebhook(
      db,
      {
        eventId: world.nextEventId(),
        stripeRefundId: refund.stripeRefundId ?? `re_${refundId}`,
        paymentIntentId: world.paymentIntentId,
        amountPence: refund.amountPence,
        status,
        shopRefundId: refundId,
        source: "refund.updated",
      },
      "off",
    );
  }

  const refundRows = (world: RefundWorld) =>
    db.select().from(shopRefund).where(eq(shopRefund.orderId, world.orderId));

  describe("the Delivery target", () => {
    it("records a delivery refund as delivery, with nothing off the artist, and holds the payout for review", async () => {
      const world = await createRefundWorld(db, "purpose-delivery");
      const refundId = await request(world, { amountPence: DELIVERY_PENCE, purpose: "delivery" });

      expect((await world.refund(refundId)).purpose).toBe("delivery");
      const row = requireDefined(await world.adjustmentFor(refundId), "adjustment");
      expect(row).toMatchObject({
        status: "waiting_for_refund",
        defaultArtistPence: 0,
        defaultDeliveryPence: DELIVERY_PENCE,
        defaultGoodwillPence: 0,
      });
      expect(await world.heldForRefund()).toBe(true);
      expect(await world.payout()).toMatchObject({ refundedPence: 0, status: "due" });
    });

    it("refuses more than the delivery charge, and says how much is left", async () => {
      const world = await createRefundWorld(db, "purpose-delivery-over");
      await request(world, { amountPence: 500, purpose: "delivery" });

      await expect(
        request(world, { amountPence: DELIVERY_PENCE, purpose: "delivery" }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "At most £7.00 of delivery can still be refunded.",
      });
      expect(await refundRows(world)).toHaveLength(1);
    });

    it("refuses a delivery refund once the charge is refunded in full, until a failed one is replaced", async () => {
      const world = await createRefundWorld(db, "purpose-delivery-full");
      const first = await request(world, { amountPence: DELIVERY_PENCE, purpose: "delivery" });

      await expect(request(world, { amountPence: 100, purpose: "delivery" })).rejects.toMatchObject(
        { statusCode: 409, message: "Delivery has been refunded in full" },
      );

      // A failed delivery refund is not money paid, so the charge can be refunded again.
      await stripe(world, first, "failed");
      const second = await request(world, { amountPence: DELIVERY_PENCE, purpose: "delivery" });
      expect((await world.refund(second)).purpose).toBe("delivery");
    });

    it("refuses delivery on an item, and on an order with no delivery charge", async () => {
      const world = await createRefundWorld(db, "purpose-delivery-bad");
      await expect(
        request(world, { amountPence: 500, purpose: "delivery", orderLineId: world.lineId }),
      ).rejects.toMatchObject({ statusCode: 400 });

      await db
        .update(shopOrder)
        .set({ fulfilmentSurchargePence: 0 })
        .where(eq(shopOrder.id, world.orderId));
      await expect(request(world, { amountPence: 500, purpose: "delivery" })).rejects.toMatchObject(
        { statusCode: 400, message: "This order had no delivery charge" },
      );
      expect(await refundRows(world)).toHaveLength(0);
    });
  });

  describe("the goodwill rule", () => {
    it("refuses part of the order with no item and no goodwill reason, and writes nothing", async () => {
      const world = await createRefundWorld(db, "purpose-rule-refused");
      for (const reason of [undefined, "damaged_in_transit" as const, "other" as const]) {
        await expect(
          request(world, { amountPence: 3_000, ...(reason ? { reason } : {}) }),
        ).rejects.toMatchObject({ statusCode: 400, message: REFUND_PURPOSE_REQUIRED_MESSAGE });
      }
      expect(await refundRows(world)).toHaveLength(0);
      expect(await world.adjustments()).toEqual([]);
      expect(await world.heldForRefund()).toBe(false);
    });

    it("takes part of the order as goodwill, which comes off nothing of the artist's", async () => {
      const world = await createRefundWorld(db, "purpose-rule-goodwill");
      const refundId = await request(world, { amountPence: 3_000, reason: "goodwill" });

      expect((await world.refund(refundId)).purpose).toBe("goodwill");
      const row = requireDefined(await world.adjustmentFor(refundId), "adjustment");
      expect([row.defaultArtistPence, row.defaultDeliveryPence, row.defaultGoodwillPence]).toEqual([
        0, 0, 3_000,
      ]);
    });

    it("takes part of an item with any reason, and everything that is left as the whole order", async () => {
      const world = await createRefundWorld(db, "purpose-rule-allowed");
      const item = await request(world, {
        amountPence: 3_000,
        orderLineId: world.lineId,
        reason: "damaged_in_transit",
      });
      expect((await world.refund(item)).purpose).toBe("item");

      const everything = await request(world, {
        amountPence: ITEM_PENCE + DELIVERY_PENCE - 3_000,
        reason: "other",
      });
      expect((await world.refund(everything)).purpose).toBe("whole_order");
    });
  });

  describe("Replaced by another refund", () => {
    const replace = (
      world: RefundWorld,
      input: { refundId: string; replacedByRefundId: string; note?: string; key?: string },
    ) =>
      createMarkRefundReplacedHandler({ uow: uow() })({
        refundId: input.refundId,
        replacedByRefundId: input.replacedByRefundId,
        note: input.note ?? "Refunded again on the same day",
        actorSubjectId: ACTOR,
        idempotencyKey: input.key ?? `replace-${world.nextEventId()}`,
      });

    /** A refund that failed, and a later one that took its place. */
    async function failedAndReplacement(label: string, replacementStatus?: "failed") {
      const world = await createRefundWorld(db, label);
      const failed = await request(world, { amountPence: 3_000, orderLineId: world.lineId });
      await stripe(world, failed, "failed");
      const replacement = await request(world, { amountPence: 3_000, orderLineId: world.lineId });
      if (replacementStatus) await stripe(world, replacement, replacementStatus);
      return { world, failed, replacement };
    }

    it("closes the failed refund, voids its adjustment, and leaves the replacement holding the payout", async () => {
      const { world, failed, replacement } = await failedAndReplacement("replace-ok");
      expect((await world.adjustmentFor(failed))?.status).toBe("refund_failed");

      const result = await replace(world, { refundId: failed, replacedByRefundId: replacement });

      expect(result).toEqual({ refundId: failed, status: "cancelled" });
      expect((await world.refund(failed)).status).toBe("cancelled");
      expect((await world.adjustmentFor(failed))?.status).toBe("void");
      expect((await world.adjustmentFor(replacement))?.status).toBe("waiting_for_refund");
      expect(await world.heldForRefund()).toBe(true);
      // Nothing was refunded or taken off the payout by closing it.
      expect(await world.payout()).toMatchObject({ refundedPence: 0, netPence: ITEM_PENCE });
    });

    it("leaves the payout held for review by the paid replacement alone, with the closed refund void", async () => {
      const { world, failed, replacement } = await failedAndReplacement("replace-release");
      await replace(world, { refundId: failed, replacedByRefundId: replacement });
      await stripe(world, replacement, "succeeded");
      // The replacement now waits for finance's review; the closed one adds no second hold.
      const rows = await world.adjustments();
      expect(rows.map((row) => row.status).sort()).toEqual(["to_review", "void"]);
      expect((await world.adjustmentFor(failed))?.status).toBe("void");
      expect((await world.adjustmentFor(replacement))?.status).toBe("to_review");
      // The hold is real, and it is the replacement's: the closed refund holds nothing.
      expect(await world.heldForRefund()).toBe(true);
    });

    it("keeps who, when and the note in the audit log, and shows them on the order", async () => {
      const { world, failed, replacement } = await failedAndReplacement("replace-audit");
      await replace(world, {
        refundId: failed,
        replacedByRefundId: replacement,
        note: "  Sent again from the dashboard  ",
      });

      const [entry] = await db
        .select()
        .from(shopAdminAudit)
        .where(
          and(eq(shopAdminAudit.targetId, failed), eq(shopAdminAudit.action, "refund_replaced")),
        );
      expect(entry).toMatchObject({
        action: "refund_replaced",
        capability: "refund.write",
        actorSubjectId: ACTOR,
      });
      expect(JSON.parse(requireDefined(entry?.afterJson, "audit detail"))).toMatchObject({
        replacedByRefundId: replacement,
        replacedByAmountPence: 3_000,
        note: "Sent again from the dashboard",
      });

      const detail = await createDrizzleAdminDetailReaders(db).getOrderDetail(world.orderId);
      const row = detail.refunds.find((refund) => refund.refundId === failed);
      expect(row?.status).toBe("cancelled");
      expect(row?.replacedBy).toMatchObject({
        refundId: replacement,
        amountPence: 3_000,
        note: "Sent again from the dashboard",
      });
      expect(detail.refunds.find((refund) => refund.refundId === replacement)?.replacedBy).toBe(
        null,
      );
      expect(detail.deliveryPence).toBe(DELIVERY_PENCE);
      expect(row?.purpose).toBe("item");
    });

    it("answers a repeat with the same key with the first result", async () => {
      const { world, failed, replacement } = await failedAndReplacement("replace-replay");
      const key = `replace-replay-${world.suffix}`;
      const first = await replace(world, {
        refundId: failed,
        replacedByRefundId: replacement,
        key,
      });
      const again = await replace(world, {
        refundId: failed,
        replacedByRefundId: replacement,
        key,
      });
      expect(again).toEqual(first);
      const audit = await db
        .select({ id: shopAdminAudit.id })
        .from(shopAdminAudit)
        .where(
          and(eq(shopAdminAudit.targetId, failed), eq(shopAdminAudit.action, "refund_replaced")),
        );
      expect(audit).toHaveLength(1);
    });

    it("refuses a refund that is not failed", async () => {
      const world = await createRefundWorld(db, "replace-not-failed");
      const pending = await request(world, { amountPence: 1_000, orderLineId: world.lineId });
      const later = await request(world, { amountPence: 1_000, orderLineId: world.lineId });

      await expect(
        replace(world, { refundId: pending, replacedByRefundId: later }),
      ).rejects.toMatchObject({ statusCode: 409 });
      await stripe(world, pending, "succeeded");
      await expect(
        replace(world, { refundId: pending, replacedByRefundId: later }),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect((await world.refund(pending)).status).toBe("succeeded");
    });

    it("refuses a replacement that is itself, earlier, failed, or on another order", async () => {
      const { world, failed, replacement } = await failedAndReplacement("replace-bad", "failed");
      // The replacement failed too: closing the first would leave the customer unrefunded.
      await expect(
        replace(world, { refundId: failed, replacedByRefundId: replacement }),
      ).rejects.toMatchObject({ statusCode: 409 });
      await expect(
        replace(world, { refundId: failed, replacedByRefundId: failed }),
      ).rejects.toMatchObject({ statusCode: 400 });
      // The other way round: the earlier refund cannot replace the later one.
      await expect(
        replace(world, { refundId: replacement, replacedByRefundId: failed }),
      ).rejects.toMatchObject({ statusCode: 400 });

      const other = await createRefundWorld(db, "replace-other-order");
      const elsewhere = await request(other, { amountPence: 1_000, orderLineId: other.lineId });
      await expect(
        replace(world, { refundId: failed, replacedByRefundId: elsewhere }),
      ).rejects.toMatchObject({ statusCode: 400 });
      await expect(
        replace(world, {
          refundId: failed,
          replacedByRefundId: "00000000-0000-4000-8000-000000000999",
        }),
      ).rejects.toMatchObject({ statusCode: 404 });
      expect((await world.refund(failed)).status).toBe("failed");
      expect((await world.adjustmentFor(failed))?.status).toBe("refund_failed");
    });

    it("refuses a replacement that already replaced another failed refund, and changes nothing", async () => {
      const world = await createRefundWorld(db, "replace-twice");
      const first = await request(world, { amountPence: 3_000, orderLineId: world.lineId });
      await stripe(world, first, "failed");
      const second = await request(world, { amountPence: 3_000, orderLineId: world.lineId });
      await stripe(world, second, "failed");
      const replacement = await request(world, { amountPence: 3_000, orderLineId: world.lineId });

      await replace(world, { refundId: first, replacedByRefundId: replacement });
      await expect(
        replace(world, { refundId: second, replacedByRefundId: replacement }),
      ).rejects.toMatchObject({
        statusCode: 409,
        message: REFUND_REPLACEMENT_ALREADY_USED_MESSAGE,
      });

      expect((await world.refund(first)).status).toBe("cancelled");
      expect((await world.refund(second)).status).toBe("failed");
      expect((await world.adjustmentFor(second))?.status).toBe("refund_failed");
      const rows = await refundRows(world);
      expect(rows.find((row) => row.id === first)?.replacedByRefundId).toBe(replacement);
      expect(rows.find((row) => row.id === second)?.replacedByRefundId).toBeNull();
    });

    it("refuses a replacement smaller than the failed refund, and changes nothing", async () => {
      const world = await createRefundWorld(db, "replace-smaller");
      const failed = await request(world, { amountPence: 3_000, orderLineId: world.lineId });
      await stripe(world, failed, "failed");
      const smaller = await request(world, { amountPence: 2_999, orderLineId: world.lineId });

      await expect(
        replace(world, { refundId: failed, replacedByRefundId: smaller }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "The refund you chose is smaller than the £30.00 refund it would replace.",
      });
      expect((await world.refund(failed)).status).toBe("failed");
      expect((await world.adjustmentFor(failed))?.status).toBe("refund_failed");
    });

    it("needs a note", async () => {
      const { world, failed, replacement } = await failedAndReplacement("replace-note");
      await expect(
        replace(world, { refundId: failed, replacedByRefundId: replacement, note: "   " }),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect((await world.refund(failed)).status).toBe("failed");
    });
  });
});
