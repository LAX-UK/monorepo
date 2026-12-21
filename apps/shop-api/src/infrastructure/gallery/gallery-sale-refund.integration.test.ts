import type { Database } from "@auction/db";
import {
  domainEvent,
  shopEdition,
  shopFulfilment,
  shopOrder,
  shopOrderLine,
  shopRefund,
  shopReturn,
} from "@auction/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  grantLaxSaleAuthority,
  importTestArtwork,
  integrationSuffix,
  requireDefined,
} from "../../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../../test-support/shop-integration-setup.js";
import { createDrizzleShopUnitOfWork } from "../drizzle-shop-transaction-effects.js";
import { createAdvanceReturnHandler } from "../handlers/admin/advance-return.handler.js";
import { createCancelAfterPossessionHandler } from "../handlers/admin/cancel-after-possession.handler.js";
import { createRequestRefundHandler } from "../handlers/admin/request-refund.handler.js";
import { createDrizzleGallerySaleWriter } from "./drizzle-gallery-sale.writer.js";

/**
 * Review finding 5: a Sold gallery sale is refunded at the gallery, so its refund is recorded as
 * settled outside LAX at once (with the gallery's method and reference) and never sent to Stripe,
 * where it could only fail for want of a payment intent. Then the print comes back through the
 * existing cancellation and return path and goes back on sale. Fixture data only.
 */
describe.skipIf(!hasShopIntegrationDb)(
  "gallery sale refund (Postgres)",
  { timeout: 60_000 },
  () => {
    let ownerPool!: pg.Pool;
    let shopPool!: pg.Pool;
    let db!: Database;
    const actor = "staff:gallery-refund-test";

    beforeAll(async () => {
      ({ ownerPool, shopPool } = await setupShopIntegrationPools());
      db = createShopDb(shopPool);
    });

    afterAll(async () => {
      await Promise.allSettled([ownerPool.end(), shopPool.end()]);
    });

    const uow = () => createDrizzleShopUnitOfWork(db, "enforce");

    async function soldGallerySale(label: string) {
      const imported = await importTestArtwork(db, label, { printPricePence: 45_000 });
      await grantLaxSaleAuthority(db, imported.artworkId, 1);
      const writer = createDrizzleGallerySaleWriter(db, {
        domainEventMode: "enforce",
        vatPolicy: { standardRateBp: 2000 },
      });
      const sale = await writer.recordSale({
        artworkId: imported.artworkId,
        unitPricePence: 45_000,
        clientPartyId: null,
        paidInFull: true,
        paymentMethod: "card_terminal",
        paymentReference: "T-0042",
        fulfilment: "collect_new_cavendish",
        actorSubjectId: actor,
      });
      const [line] = await db
        .select()
        .from(shopOrderLine)
        .where(eq(shopOrderLine.orderId, sale.orderId));
      return {
        orderId: sale.orderId,
        line: requireDefined(line, "order line"),
        editionId: requireDefined(line?.editionId, "edition id"),
        suffix: integrationSuffix(label),
      };
    }

    const refundsOf = (orderId: string) =>
      db.select().from(shopRefund).where(eq(shopRefund.orderId, orderId));
    const orderStatus = async (orderId: string) =>
      requireDefined(
        (
          await db
            .select({ status: shopOrder.status })
            .from(shopOrder)
            .where(eq(shopOrder.id, orderId))
        )[0],
        "order",
      ).status;
    const eventsOf = async (ids: string[], type: string) =>
      db
        .select({ id: domainEvent.id })
        .from(domainEvent)
        .where(and(inArray(domainEvent.aggregateId, ids), eq(domainEvent.eventType, type)));

    it("settles a gallery refund at once with its method and reference, never through Stripe", async () => {
      const sale = await soldGallerySale("gal-refund");
      const requestRefund = createRequestRefundHandler({ uow: uow() });

      // A gallery order's refund must say how the gallery paid it.
      await expect(
        requestRefund({
          orderId: sale.orderId,
          amountPence: 5_000,
          reason: "goodwill",
          actorSubjectId: actor,
          idempotencyKey: `r0-${sale.suffix}`,
        }),
      ).rejects.toMatchObject({ statusCode: 400 });
      await expect(
        requestRefund({
          orderId: sale.orderId,
          amountPence: 5_000,
          reason: "goodwill",
          actorSubjectId: actor,
          idempotencyKey: `r1-${sale.suffix}`,
          galleryRefund: { method: "card_terminal", reference: " " },
        }),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(await refundsOf(sale.orderId)).toHaveLength(0);

      const partial = await requestRefund({
        orderId: sale.orderId,
        amountPence: 5_000,
        reason: "goodwill",
        actorSubjectId: actor,
        idempotencyKey: `r2-${sale.suffix}`,
        galleryRefund: { method: "card_terminal", reference: " RF-0007 " },
      });
      expect(partial.status).toBe("succeeded");
      const [refund] = await refundsOf(sale.orderId);
      expect(refund).toMatchObject({
        status: "succeeded",
        amountPence: 5_000,
        settledOutsideReference: "RF-0007",
        settledOutsideReason: "Refunded in the gallery: card terminal",
        settledOutsideBySubjectId: actor,
        stripeRefundId: null,
      });
      expect(await orderStatus(sale.orderId)).toBe("partially_refunded");
      expect(await eventsOf([partial.refundId], "shop.refund.requested")).toHaveLength(1);
      expect(await eventsOf([partial.refundId], "shop.refund.completed")).toHaveLength(1);

      // Not pending, so the Stripe runner (which claims pending refunds only) never sends it.
      expect((await refundsOf(sale.orderId))[0]?.status).toBe("succeeded");
    });

    it("takes the print back through the return path and puts it back on sale", async () => {
      const sale = await soldGallerySale("gal-return");
      // The buyer collected the print, inside the cancellation period.
      await db
        .update(shopOrder)
        .set({ refundPeriodEndsAt: new Date(Date.now() + 24 * 60 * 60 * 1000) })
        .where(eq(shopOrder.id, sale.orderId));
      await db
        .update(shopFulfilment)
        .set({ status: "collected" })
        .where(eq(shopFulfilment.orderId, sale.orderId));

      const cancel = createCancelAfterPossessionHandler({ uow: uow() });
      await expect(
        cancel({
          orderLineId: sale.line.id,
          editionId: sale.editionId,
          actorSubjectId: actor,
          idempotencyKey: `c0-${sale.suffix}`,
        }),
      ).rejects.toMatchObject({ statusCode: 400 });

      const cancelled = await cancel({
        orderLineId: sale.line.id,
        editionId: sale.editionId,
        actorSubjectId: actor,
        idempotencyKey: `c1-${sale.suffix}`,
        galleryRefund: { method: "cash" },
      });
      const returnId = requireDefined(cancelled.returnId, "return id");
      const [refund] = await refundsOf(sale.orderId);
      expect(refund).toMatchObject({
        status: "succeeded",
        amountPence: 45_000,
        source: "cancellation",
        settledOutsideReference: "Cash",
        settledOutsideReason: "Refunded in the gallery: cash",
      });
      expect(await orderStatus(sale.orderId)).toBe("refunded");
      expect(await eventsOf([returnId], "shop.cancellation.requested")).toHaveLength(1);
      expect(await eventsOf([cancelled.refundId], "shop.refund.completed")).toHaveLength(1);

      const advance = createAdvanceReturnHandler({ uow: uow() });
      await advance({
        returnId,
        to: "in_transit",
        actorSubjectId: actor,
        idempotencyKey: `t-${sale.suffix}`,
      });
      const received = await advance({
        returnId,
        to: "received",
        disposition: "back_on_sale",
        actorSubjectId: actor,
        idempotencyKey: `rcv-${sale.suffix}`,
      });
      expect(received).toMatchObject({ status: "received", onSale: true });
      const [edition] = await db
        .select()
        .from(shopEdition)
        .where(eq(shopEdition.id, sale.editionId));
      expect(edition?.listingStatus).toBe("authorised");
      expect(await eventsOf([sale.editionId], "shop.edition.released")).toHaveLength(1);
      const [row] = await db.select().from(shopReturn).where(eq(shopReturn.id, returnId));
      expect(row?.status).toBe("received");
    });
  },
);
