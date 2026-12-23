import type { Database } from "@auction/db";
import { domainEvent, shopEdition, shopOrder, shopOrderLine, shopParty } from "@auction/db/schema";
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
import { createGallerySaleCommands } from "./gallery-sale-commands.js";

/**
 * Review findings 6 and 10, through the commands lax admin's routes call (one shop transaction per
 * command, behind the admin idempotency key), not the bare writer: the artwork's advisory xact
 * lock and the `FOR UPDATE SKIP LOCKED` pick only hold inside that transaction. Fixture data only.
 */
describe.skipIf(!hasShopIntegrationDb)(
  "gallery sale commands in their transaction (Postgres)",
  { timeout: 60_000 },
  () => {
    let ownerPool!: pg.Pool;
    let shopPool!: pg.Pool;
    let db!: Database;
    const actor = { actorSubjectId: "staff:gallery-race-test" };

    beforeAll(async () => {
      ({ ownerPool, shopPool } = await setupShopIntegrationPools());
      db = createShopDb(shopPool);
    });

    afterAll(async () => {
      await Promise.allSettled([ownerPool.end(), shopPool.end()]);
    });

    const commands = () =>
      createGallerySaleCommands({
        uow: createDrizzleShopUnitOfWork(db, "enforce"),
        domainEventMode: "enforce",
        vatPolicy: { standardRateBp: 2000 },
      });

    async function onePrint(label: string) {
      const imported = await importTestArtwork(db, label, { printPricePence: 45_000 });
      await grantLaxSaleAuthority(db, imported.artworkId, 1);
      return imported.artworkId;
    }

    const paidWalkIn = (artworkId: string) => ({
      artworkId,
      unitPricePence: 45_000,
      clientPartyId: null,
      paidInFull: true,
      paymentMethod: "cash" as const,
      paymentReference: null,
      fulfilment: "collect_new_cavendish" as const,
      ...actor,
    });

    /** Every order with a line for the artwork, with its status. */
    async function ordersFor(artworkId: string) {
      return db
        .selectDistinct({ id: shopOrder.id, status: shopOrder.status })
        .from(shopOrder)
        .innerJoin(shopOrderLine, eq(shopOrderLine.orderId, shopOrder.id))
        .where(eq(shopOrderLine.artworkId, artworkId));
    }

    it("sells the last print once when two staff record it at the same moment", async () => {
      const artworkId = await onePrint("gal-race");
      const gallery = commands();
      const suffix = integrationSuffix("gal-race");
      const results = await Promise.allSettled([
        gallery.recordSale(paidWalkIn(artworkId), { idempotencyKey: `a-${suffix}`, ...actor }),
        gallery.recordSale(paidWalkIn(artworkId), { idempotencyKey: `b-${suffix}`, ...actor }),
      ]);
      const won = results.filter((r) => r.status === "fulfilled");
      const lost = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(1);
      expect(lost[0]?.reason).toMatchObject({ statusCode: 409 });

      // One order exists and is paid; the loser's transaction left nothing behind.
      const orders = await ordersFor(artworkId);
      expect(orders).toEqual([{ id: expect.any(String), status: "paid" }]);
      const editions = await db
        .select({ listingStatus: shopEdition.listingStatus })
        .from(shopEdition)
        .where(eq(shopEdition.artworkId, artworkId));
      expect(editions.filter((e) => e.listingStatus === "sold")).toHaveLength(1);
      expect(editions.filter((e) => e.listingStatus === "reserved")).toHaveLength(0);
      const paidEvents = await db
        .select({ id: domainEvent.id })
        .from(domainEvent)
        .where(
          and(
            inArray(
              domainEvent.aggregateId,
              orders.map((o) => o.id),
            ),
            eq(domainEvent.eventType, "shop.order.paid"),
          ),
        );
      expect(paidEvents).toHaveLength(1);

      // The winner's request sent again replays its answer and sells nothing more.
      const winner = requireDefined(won[0], "winner") as PromiseFulfilledResult<{
        orderId: string;
      }>;
      const winningKey = results[0]?.status === "fulfilled" ? `a-${suffix}` : `b-${suffix}`;
      const replay = await gallery.recordSale(paidWalkIn(artworkId), {
        idempotencyKey: winningKey,
        ...actor,
      });
      expect(replay.orderId).toBe(winner.value.orderId);
      expect(await ordersFor(artworkId)).toHaveLength(1);
    });

    it("answers a refused paid transition with a 409 and rolls the payment back (finding 10)", async () => {
      const artworkId = await onePrint("gal-refused");
      const gallery = commands();
      const suffix = integrationSuffix("gal-refused");
      const [client] = await db
        .insert(shopParty)
        .values({ displayName: `Test Client ${suffix}` })
        .returning();
      const reserved = await gallery.recordSale(
        {
          ...paidWalkIn(artworkId),
          clientPartyId: requireDefined(client, "client").id,
          paidInFull: false,
          paymentMethod: null,
        },
        { idempotencyKey: `res-${suffix}`, ...actor },
      );
      // Something else took the print off the reservation (a repair by hand, say).
      await db
        .update(shopEdition)
        .set({ listingStatus: "authorised", reservedByOrderId: null, reservedUntil: null })
        .where(eq(shopEdition.reservedByOrderId, reserved.orderId));

      await expect(
        gallery.markPaidInFull(
          { orderId: reserved.orderId, paymentMethod: "cash", paymentReference: null, ...actor },
          { idempotencyKey: `pay-${suffix}`, ...actor },
        ),
      ).rejects.toMatchObject({
        name: "ShopApiError",
        statusCode: 409,
        message:
          "The print is no longer reserved for this sale. Cancel the sale and record it again",
      });
      const [order] = await db
        .select({ status: shopOrder.status, paidAt: shopOrder.paidAt })
        .from(shopOrder)
        .where(eq(shopOrder.id, reserved.orderId));
      expect(order).toEqual({ status: "pending_payment", paidAt: null });
    });
  },
);
