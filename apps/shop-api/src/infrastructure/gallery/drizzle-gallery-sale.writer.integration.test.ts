import {
  domainEvent,
  shopArtwork,
  shopEdition,
  shopGallerySale,
  shopOrder,
  shopOrderLine,
  shopParty,
} from "@auction/db/schema";
import { ORDER_MIRROR_EVENT_TYPES } from "@auction/types";
import { and, asc, eq, inArray } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { presentOrder } from "../../presenters/commerce.presenter.js";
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
import { createDrizzleAdminReadRepository } from "../drizzle-admin-read.repository.js";
import { createDrizzleOrderRepository } from "../drizzle-order.repository.js";
import { createDrizzleGallerySaleWriter } from "./drizzle-gallery-sale.writer.js";

/**
 * A gallery print sale against Postgres as shop_app: the print is allocated by checkout's own
 * reservation, payment in full goes through the one paid transition, and the events the Zoho
 * order mirror and the books read are written in the same transaction (the outbox). Fixture data
 * only: no real people.
 */
describe.skipIf(!hasShopIntegrationDb)("gallery print sale (Postgres)", { timeout: 60_000 }, () => {
  let ownerPool!: pg.Pool;
  let shopPool!: pg.Pool;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
  });

  afterAll(async () => {
    await Promise.allSettled([ownerPool.end(), shopPool.end()]);
  });

  /** A published prints listing with `count` LAX prints on sale, and a writer that checks events. */
  async function listing(label: string, count = 2) {
    const db = createShopDb(shopPool);
    const imported = await importTestArtwork(db, label, { printPricePence: 45_000 });
    await grantLaxSaleAuthority(db, imported.artworkId, count);
    const writer = createDrizzleGallerySaleWriter(db, {
      // Enforce: every payload is checked against the event catalogue before it is written.
      domainEventMode: "enforce",
      vatPolicy: { standardRateBp: 2000 },
    });
    const eventsOf = async (orderId: string) =>
      (
        await db
          .select({ type: domainEvent.eventType, payload: domainEvent.payload })
          .from(domainEvent)
          .where(eq(domainEvent.aggregateId, orderId))
          .orderBy(asc(domainEvent.id))
      ).map((row) => row.type);
    const lineOf = async (orderId: string) =>
      requireDefined(
        (await db.select().from(shopOrderLine).where(eq(shopOrderLine.orderId, orderId)))[0],
        "order line",
      );
    const orderOf = async (orderId: string) =>
      requireDefined(
        (await db.select().from(shopOrder).where(eq(shopOrder.id, orderId)))[0],
        "order",
      );
    const editionOf = async (editionId: string) =>
      requireDefined(
        (await db.select().from(shopEdition).where(eq(shopEdition.id, editionId)))[0],
        "edition",
      );
    return { db, artworkId: imported.artworkId, writer, eventsOf, lineOf, orderOf, editionOf };
  }

  /** A client with no LAX account: a Reserved sale needs someone to chase for payment. */
  async function clientParty(db: ReturnType<typeof createShopDb>, label: string) {
    const [party] = await db
      .insert(shopParty)
      .values({ displayName: `Test Client ${integrationSuffix(label)}` })
      .returning();
    return requireDefined(party, "client").id;
  }

  const walkIn = (artworkId: string) => ({
    artworkId,
    unitPricePence: 45_000,
    clientPartyId: null,
    paidInFull: true,
    paymentMethod: "card_terminal" as const,
    paymentReference: " T-0042 ",
    fulfilment: "collect_new_cavendish" as const,
    actorSubjectId: "staff:gallery-test",
  });

  it("sells a walk-in the next print, paid in full: Sold, invoiced, and the order events written", async () => {
    const { db, artworkId, writer, eventsOf, lineOf, orderOf, editionOf } =
      await listing("gal-paid");

    const first = await writer.recordSale(walkIn(artworkId));
    expect(first.status).toBe("sold");
    expect(first.orderReference).toMatch(/^LAX-S-\d+$/);

    const order = await orderOf(first.orderId);
    expect(order.salesChannel).toBe("gallery");
    expect(order.status).toBe("paid");
    expect(order.paidAt).not.toBeNull();
    expect(order.invoiceNumber).toMatch(/^LAX-INV-\d{6,}$/);
    expect(order.identitySubjectId).toMatch(/^gallery:/);
    expect(order.totalPence).toBe(45_000);
    expect(order.checkoutExpiresAt).toBeNull();

    // VAT on the line as an online order: 20 % included in £450.00 is £75.00.
    const line = await lineOf(first.orderId);
    expect(line.unitPricePence).toBe(45_000);
    expect(line.vatRateBp).toBe(2000);
    expect(line.vatPence).toBe(7_500);
    expect(first.editionNumber).toBe(line.editionNumber);

    const edition = await editionOf(requireDefined(line.editionId, "edition id"));
    expect(edition.listingStatus).toBe("sold");
    expect(edition.reservedByOrderId).toBeNull();
    const [buyer] = await db
      .select()
      .from(shopParty)
      .where(eq(shopParty.id, edition.ownerPartyId as string));
    expect(buyer?.displayName).toBe("Gallery customer");
    expect(order.buyerPartyId).toBe(buyer?.id);

    const [sale] = await db
      .select()
      .from(shopGallerySale)
      .where(eq(shopGallerySale.orderId, first.orderId));
    expect(sale).toMatchObject({
      paymentMethod: "card_terminal",
      paymentReference: "T-0042",
      clientPartyId: null,
      recordedBySubjectId: "staff:gallery-test",
      paidInFullBySubjectId: "staff:gallery-test",
      cancelledAt: null,
    });
    expect(sale?.paidInFullAt).not.toBeNull();

    // The outbox: the order's own events, the ones the Zoho order mirror hears among them.
    const orderEvents = await eventsOf(first.orderId);
    expect(orderEvents).toEqual(
      expect.arrayContaining(["shop.order.paid", "shop.accounting.order_paid"]),
    );
    const editionEvents = await db
      .select({ type: domainEvent.eventType })
      .from(domainEvent)
      .where(inArray(domainEvent.aggregateId, [line.id, edition.id]));
    expect(editionEvents.map((row) => row.type)).toEqual(
      expect.arrayContaining(["shop.edition.reserved", "shop.edition.sold"]),
    );
    const mirrored = [...orderEvents, ...editionEvents.map((row) => row.type)].filter((type) =>
      ORDER_MIRROR_EVENT_TYPES.includes(type),
    );
    expect(mirrored).toEqual(expect.arrayContaining(["shop.order.paid", "shop.edition.sold"]));
    const [paidEvent] = await db
      .select({ payload: domainEvent.payload })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.aggregateId, first.orderId),
          eq(domainEvent.eventType, "shop.order.paid"),
        ),
      );
    expect(paidEvent?.payload).toMatchObject({
      orderId: first.orderId,
      identitySubjectId: order.identitySubjectId,
      totalPence: 45_000,
      lineCount: 1,
    });

    // The next sale takes the next print of the run, through the same allocation.
    const second = await writer.recordSale({ ...walkIn(artworkId), paymentMethod: "cash" });
    const secondLine = await lineOf(second.orderId);
    expect(secondLine.editionId).not.toBe(line.editionId);
    if (line.editionNumber !== null && secondLine.editionNumber !== null) {
      expect(secondLine.editionNumber).toBeGreaterThan(line.editionNumber);
    }
    const [cashSale] = await db
      .select()
      .from(shopGallerySale)
      .where(eq(shopGallerySale.orderId, second.orderId));
    expect(cashSale?.paymentReference).toBeNull();

    // And with the run sold out, a third is refused before anything is written.
    await expect(writer.recordSale(walkIn(artworkId))).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("reserves the print for a client until paid in full, then sells it on the client's account", async () => {
    const { db, artworkId, writer, eventsOf, lineOf, orderOf, editionOf } = await listing(
      "gal-res",
      1,
    );
    const subject = `subject-${integrationSuffix("gal-client")}`;
    const [client] = await db
      .insert(shopParty)
      .values({ displayName: "Test Client", identitySubjectId: subject })
      .returning();

    const reserved = await writer.recordSale({
      ...walkIn(artworkId),
      clientPartyId: requireDefined(client, "client").id,
      paidInFull: false,
      paymentMethod: null,
      paymentReference: null,
    });
    expect(reserved.status).toBe("reserved");
    const pending = await orderOf(reserved.orderId);
    expect(pending.status).toBe("pending_payment");
    expect(pending.invoiceNumber).toBeNull();
    expect(pending.identitySubjectId).toBe(subject);
    const line = await lineOf(reserved.orderId);
    const held = await editionOf(requireDefined(line.editionId, "edition id"));
    expect(held.listingStatus).toBe("reserved");
    expect(held.reservedByOrderId).toBe(reserved.orderId);
    // Reserved is not Sold: nothing the mirror or the books read is written yet.
    expect(await eventsOf(reserved.orderId)).not.toContain("shop.order.paid");

    // The client's own view knows it is a gallery sale, so the Shop never takes it for a checkout
    // in progress (no "Resume payment", no "time to pay has run out").
    const buyerView = requireDefined(
      await createDrizzleOrderRepository(db).getOrder(subject, reserved.orderId),
      "client's order",
    );
    expect(presentOrder(buyerView)).toMatchObject({
      status: "pending_payment",
      soldInGallery: true,
      checkoutExpiresAt: null,
    });

    // Another sale cannot take the reserved print.
    await expect(writer.recordSale(walkIn(artworkId))).rejects.toMatchObject({ statusCode: 409 });

    await expect(
      writer.markPaidInFull({
        orderId: reserved.orderId,
        paymentMethod: "bank_transfer",
        paymentReference: "  ",
        actorSubjectId: "staff:gallery-test",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const paid = await writer.markPaidInFull({
      orderId: reserved.orderId,
      paymentMethod: "bank_transfer",
      paymentReference: "BT-778",
      actorSubjectId: "staff:gallery-test",
    });
    expect(paid.status).toBe("sold");
    const order = await orderOf(reserved.orderId);
    expect(order.status).toBe("paid");
    expect(order.invoiceNumber).toMatch(/^LAX-INV-/);
    const sold = await editionOf(held.id);
    expect(sold.listingStatus).toBe("sold");
    expect(sold.ownerPartyId).toBe(client?.id);
    expect(await eventsOf(reserved.orderId)).toEqual(
      expect.arrayContaining(["shop.order.paid", "shop.accounting.order_paid"]),
    );

    // Paid once: a second payment or a cancel is refused.
    await expect(
      writer.markPaidInFull({
        orderId: reserved.orderId,
        paymentMethod: "cash",
        paymentReference: null,
        actorSubjectId: "staff:gallery-test",
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      writer.cancelReserved({ orderId: reserved.orderId, actorSubjectId: "staff:gallery-test" }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("cancels a reserved sale: the print goes back on sale and can be sold again", async () => {
    const { db, artworkId, writer, eventsOf, lineOf, orderOf, editionOf } = await listing(
      "gal-cancel",
      1,
    );
    const reserved = await writer.recordSale({
      ...walkIn(artworkId),
      clientPartyId: await clientParty(db, "gal-cancel"),
      paidInFull: false,
      paymentMethod: null,
      paymentReference: null,
    });
    const line = await lineOf(reserved.orderId);
    const cancelled = await writer.cancelReserved({
      orderId: reserved.orderId,
      actorSubjectId: "staff:gallery-test",
    });
    expect(cancelled.status).toBe("cancelled");
    expect((await orderOf(reserved.orderId)).status).toBe("cancelled");
    const released = await editionOf(requireDefined(line.editionId, "edition id"));
    expect(released.listingStatus).toBe("authorised");
    expect(released.reservedByOrderId).toBeNull();
    const releasedEvents = await db
      .select({ type: domainEvent.eventType })
      .from(domainEvent)
      .where(eq(domainEvent.aggregateId, released.id));
    expect(releasedEvents.map((row) => row.type)).toContain("shop.edition.released");
    expect(await eventsOf(reserved.orderId)).not.toContain("shop.order.paid");
    await expect(
      writer.cancelReserved({ orderId: reserved.orderId, actorSubjectId: "staff:gallery-test" }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const again = await writer.recordSale(walkIn(artworkId));
    expect((await lineOf(again.orderId)).editionId).toBe(line.editionId);
  });

  it("refuses an unknown client, a missing payment and a price of nothing", async () => {
    const { artworkId, writer } = await listing("gal-refuse", 1);
    await expect(
      writer.recordSale({
        ...walkIn(artworkId),
        clientPartyId: "00000000-0000-4000-8000-00000000dead",
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      writer.recordSale({ ...walkIn(artworkId), paymentMethod: null }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      writer.recordSale({ ...walkIn(artworkId), paymentReference: null }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      writer.recordSale({ ...walkIn(artworkId), unitPricePence: 0 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reserves a print only for a client: a walk-in sale not paid in full is refused (finding 7)", async () => {
    const { db, artworkId, writer } = await listing("gal-walkin-res", 1);
    const before = await db.select({ id: shopOrder.id }).from(shopOrder);
    await expect(
      writer.recordSale({
        ...walkIn(artworkId),
        paidInFull: false,
        paymentMethod: null,
        paymentReference: null,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    // Nothing was written: no order, and the print is still on sale for a paid walk-in.
    expect((await db.select({ id: shopOrder.id }).from(shopOrder)).length).toBe(before.length);
    expect((await writer.recordSale(walkIn(artworkId))).status).toBe("sold");
  });

  it("gives the print's listing price with the artwork lookup, for the sale to start from (finding 8)", async () => {
    const { db, artworkId } = await listing("gal-lookup", 1);
    const [row] = await db
      .select({ title: shopArtwork.title })
      .from(shopArtwork)
      .where(eq(shopArtwork.id, artworkId));
    const items = await createDrizzleAdminReadRepository(db).lookups.searchArtworks({
      q: requireDefined(row, "artwork").title,
      limit: 10,
    });
    expect(items.find((item) => item.artworkId === artworkId)?.printPricePence).toBe(45_000);
  });

  it("lists gallery sales by channel and payment method, and never as held out of the sweep", async () => {
    const { db, artworkId, writer } = await listing("gal-list", 2);
    const sold = await writer.recordSale(walkIn(artworkId));
    const reserved = await writer.recordSale({
      ...walkIn(artworkId),
      clientPartyId: await clientParty(db, "gal-list"),
      paidInFull: false,
      paymentMethod: null,
      paymentReference: null,
    });
    const repo = createDrizzleAdminReadRepository(db);

    const gallery = await repo.orders.listOrders({ channel: "gallery", limit: 100 });
    const byId = new Map(gallery.items.map((item) => [item.orderId, item]));
    expect(gallery.items.every((item) => item.salesChannel === "gallery")).toBe(true);
    expect(byId.get(sold.orderId)).toMatchObject({
      salesChannel: "gallery",
      buyerName: "Gallery customer",
      heldOutOfSweep: false,
      gallerySale: { status: "sold", paymentMethod: "card_terminal", paymentReference: "T-0042" },
    });
    expect(byId.get(reserved.orderId)).toMatchObject({
      status: "pending_payment",
      heldOutOfSweep: false,
      gallerySale: { status: "reserved", paymentMethod: null },
    });
    expect(byId.get(reserved.orderId)?.buyerName).toMatch(/^Test Client/);

    const terminal = await repo.orders.listOrders({
      channel: "gallery",
      payment: "card_terminal",
      limit: 100,
    });
    expect(terminal.items.map((item) => item.orderId)).toContain(sold.orderId);
    expect(terminal.items.map((item) => item.orderId)).not.toContain(reserved.orderId);

    const byReference = await repo.orders.listOrders({ q: "T-0042", limit: 100 });
    expect(byReference.items.map((item) => item.orderId)).toContain(sold.orderId);

    const held = await repo.orders.listOrders({ checkout: "held", limit: 100 });
    expect(held.items.map((item) => item.orderId)).not.toContain(reserved.orderId);

    const online = await repo.orders.listOrders({ channel: "shop", limit: 100 });
    expect(online.items.map((item) => item.orderId)).not.toContain(sold.orderId);
  });
});
