import type { Database } from "@auction/db";
import {
  domainEvent,
  shopAdminAudit,
  shopArtwork,
  shopEdition,
  shopEditionStockBatch,
  shopOrder,
  shopOrderLine,
  shopOriginalSale,
  shopParty,
} from "@auction/db/schema";
import type { AdminEditionFacts, AdminNewRunInput } from "@auction/shop-contracts";
import { ShopDomainError } from "@auction/shop-domain";
import { and, eq, inArray, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editionFactsInput } from "../../application/edition-runs/edition-run-input.js";
import { createEditionRunServices } from "../../application/edition-runs/edition-run-services.js";
import { ShopApiError } from "../../errors/shop-api-error.js";
import { integrationSuffix, requireDefined } from "../../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../../test-support/shop-integration-setup.js";
import { createDrizzleAdminArtworkReader } from "../drizzle-admin-artwork.reader.js";
import { createDrizzleArtistCatalogueWriter } from "../drizzle-artist-catalogue.writer.js";
import { createDrizzleArtworkCatalogueWriter } from "../drizzle-artwork-catalogue.writer.js";
import { cancelShopCheckoutSession } from "../drizzle-payment-event.processor.js";
import { createDrizzleSaleAuthorityWriter } from "../drizzle-sale-authority.writer.js";
import { createDrizzleShopUnitOfWork } from "../drizzle-shop-transaction-effects.js";
import { ensureLaxShopParty } from "../ensure-lax-party.js";
import { createDrizzleOriginalSaleWriter } from "../phase/drizzle-original-sale.writer.js";
import { reserveEditionsForCheckoutOrder } from "../shop-checkout-reservation.js";
import { createShopDomainEventPublisher } from "../shop-domain-event-publisher.js";
import {
  settleCollectorHoldsForPrints,
  transferHeldPrintsToCollector,
} from "./collector-transfer.js";
import { createDrizzleEditionRunUnitOfWork } from "./drizzle-edition-run.unit-of-work.js";

const ACTOR = "edition-runs-it-staff";
const key = () => `idem-${integrationSuffix("er")}`;
const resolveMediaUrl = (value: string | null | undefined) => (value ? `/${value}` : null);
const UNSIGNED: AdminEditionFacts = {
  numbering: "none",
  signature: { kind: "unsigned" },
  certificate: { kind: "none" },
};

describe.skipIf(!hasShopIntegrationDb)("edition runs end to end", { timeout: 60_000 }, () => {
  let shopPool: pg.Pool;
  let ownerPool: pg.Pool;
  let db: Database;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    db = createShopDb(shopPool);
  });

  afterAll(async () => {
    await shopPool.end();
    await ownerPool.end();
  });

  function setup() {
    const uow = createDrizzleShopUnitOfWork(db, "off");
    const services = createEditionRunServices({
      uow: createDrizzleEditionRunUnitOfWork(uow),
      clock: { now: () => new Date() },
    });
    return {
      services,
      writer: createDrizzleArtworkCatalogueWriter(uow, {
        resolveMediaUrl,
        editionRuns: services.recorder,
        originalPrints: services.originalPrintsRecorder,
        releaseAlerts: { recordPublished: async () => ({ queued: 0 }) },
      }),
      artists: createDrizzleArtistCatalogueWriter(uow),
      reader: createDrizzleAdminArtworkReader(db, { resolveMediaUrl }),
      authority: createDrizzleSaleAuthorityWriter(db, "off"),
    };
  }

  async function artist(label: string) {
    const { artists } = setup();
    return artists.createArtist({
      displayName: `Artist ${label}`,
      slug: `it-er-artist-${integrationSuffix(label)}`,
      discipline: null,
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
  }

  async function newArtwork(
    label: string,
    run: AdminNewRunInput | null,
    options: { artistId?: string; sourceOriginalArtworkId?: string } = {},
  ) {
    const { writer } = setup();
    const artistId = options.artistId ?? (await artist(label)).artistId;
    const created = await writer.createArtwork({
      slug: `it-er-${integrationSuffix(label)}`,
      title: `Run ${label}`,
      artistId,
      yearCreated: 2025,
      medium: "Giclée",
      dimensions: null,
      description: null,
      run,
      printPricePence: run ? 42_000 : null,
      saleState: run ? "for_sale" : "price_on_application",
      salesChannel: run ? "shop" : "art",
      images: [],
      ...(options.sourceOriginalArtworkId
        ? { sourceOriginalArtworkId: options.sourceOriginalArtworkId }
        : {}),
      seoTitle: null,
      seoDescription: null,
      canSetPrice: true,
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    return { ...created, artistId };
  }

  async function detail(artworkId: string) {
    return requireDefined(await setup().reader.getArtwork(artworkId), "detail");
  }

  async function artistParty(artworkId: string) {
    const [row] = await db
      .select({ ownerPartyId: shopEdition.ownerPartyId })
      .from(shopEdition)
      .where(and(eq(shopEdition.artworkId, artworkId), eq(shopEdition.allocation, "artist")))
      .limit(1);
    return requireDefined(row?.ownerPartyId, "artist party");
  }

  it("creates each template with its prints, and reads the run back for the editor", async () => {
    const standard = await newArtwork("std", { spec: { type: "lax_standard" } });
    expect((await detail(standard.artworkId)).editions.byAllocation).toEqual({
      original_buyer_entitlement: 10,
      artist: 10,
      lax: 4,
    });
    const custom = await newArtwork("custom", {
      spec: { type: "custom_limited", size: 40, allocation: { buyer: 0, artist: 30, lax: 10 } },
      proofsKept: { ap: 3, pp: 1, hc: 0, bat: 0 },
    });
    const customDetail = await detail(custom.artworkId);
    expect(customDetail.editions.size).toBe(40);
    expect(customDetail.run?.spec).toMatchObject({ type: "custom_limited", size: 40 });
    expect(customDetail.run?.proofsKept.ap).toBe(3);
    const open = await newArtwork("open", {
      spec: { type: "open", defaultArtistPct: 50 },
      facts: UNSIGNED,
      factsConfirmed: true,
      firstBatch: { artistCount: 10, laxCount: 10, custody: "unprinted" },
    });
    const openDetail = await detail(open.artworkId);
    expect(openDetail.run?.stock).toMatchObject({ onSale: 10, toPrint: 20, nextStockRef: 21 });
    expect(openDetail.run?.stock?.batches).toHaveLength(1);
    expect(openDetail.run?.factsConfirmed?.at).toBeTruthy();
  });

  it("blocks publishing until the facts are confirmed", async () => {
    const { writer, services } = setup();
    const artwork = await newArtwork("publish", { spec: { type: "lax_standard" } });
    expect((await detail(artwork.artworkId)).publishBlockers).toContain("edition_facts_incomplete");
    await db
      .update(shopEdition)
      .set({ listingStatus: "not_authorised" })
      .where(eq(shopEdition.artworkId, artwork.artworkId));
    const publish = () =>
      writer.setVisibility({
        artworkId: artwork.artworkId,
        action: "publish",
        actorSubjectId: ACTOR,
        idempotencyKey: key(),
      });
    await expect(publish()).rejects.toThrow(ShopDomainError);
    await services.facts.save({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      artworkId: artwork.artworkId,
      facts: editionFactsInput(UNSIGNED),
      confirmed: true,
      expectedFactsVersion: null,
    });
    const blockers = (await detail(artwork.artworkId)).publishBlockers;
    expect(blockers).not.toContain("edition_facts_incomplete");
  });

  it("fixes the size once a print is offered, and caps sale authority at the prints held", async () => {
    const { services, authority } = setup();
    const artwork = await newArtwork("lock", {
      spec: { type: "custom_limited", size: 40, allocation: { buyer: 0, artist: 30, lax: 10 } },
    });
    const ownerPartyId = await artistParty(artwork.artworkId);
    await expect(
      authority.grantSaleAuthority({
        artworkId: artwork.artworkId,
        ownerPartyId,
        authorisedCount: 31,
        evidenceNote: "too many",
        recordedBySubjectId: ACTOR,
      }),
    ).rejects.toThrow("You can offer at most 30 prints");
    const granted = await authority.grantSaleAuthority({
      artworkId: artwork.artworkId,
      ownerPartyId,
      authorisedCount: 30,
      evidenceNote: "all of the artist's share",
      recordedBySubjectId: ACTOR,
    });
    expect(granted.authorisedCount).toBe(30);
    const after = await detail(artwork.artworkId);
    expect(after.run?.locks).toEqual({ sizeAndAllocationLocked: true, factsLocked: false });
    await expect(
      services.runs.replace({
        actorSubjectId: ACTOR,
        idempotencyKey: key(),
        artworkId: artwork.artworkId,
        run: { type: "lax_standard" },
        proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
        expectedVersion: after.version,
      }),
    ).rejects.toThrow("Prints have been offered for sale, so the run is fixed");
  });

  it("authorises unnumbered open edition prints by stock reference", async () => {
    const { authority } = setup();
    const artwork = await newArtwork("open-authority", {
      // All the artist's: the ratio apportions the batch, so 4 prints are 4 artist prints.
      spec: { type: "open", ratio: { buyer: 0, artist: 1, lax: 0 } },
      firstBatch: { quantity: 4, custody: "stored", storageLocation: "Chest A" },
    });
    const ownerPartyId = await artistParty(artwork.artworkId);
    const granted = await authority.grantSaleAuthority({
      artworkId: artwork.artworkId,
      ownerPartyId,
      authorisedCount: 3,
      evidenceNote: "three open edition prints",
      recordedBySubjectId: ACTOR,
    });
    expect(granted.editionNumbersAuthorised).toEqual([1, 2, 3]);
  });

  it("never sells more open edition prints than are on sale, under concurrent checkouts", async () => {
    const artwork = await newArtwork("oversell", {
      spec: { type: "open", defaultArtistPct: 0 },
      firstBatch: { quantity: 3, custody: "stored", storageLocation: "Chest B" },
    });
    // Only a live artwork sells; publishing itself is covered above.
    await db
      .update(shopArtwork)
      .set({ publishedAt: new Date() })
      .where(eq(shopArtwork.id, artwork.artworkId));
    const events = createShopDomainEventPublisher("off");
    const orderIds: string[] = [];
    const attempts = await Promise.allSettled(
      Array.from({ length: 6 }, async (_, index) => {
        const [order] = await db
          .insert(shopOrder)
          .values({
            identitySubjectId: `subject-oversell-${index}-${Date.now()}`,
            fulfilment: "collect_brunswick",
            merchandiseSubtotalPence: 42_000,
            fulfilmentSurchargePence: 0,
            totalPence: 42_000,
            idempotencyKey: `idem-oversell-${integrationSuffix(String(index))}`,
            status: "pending_payment",
          })
          .returning({ id: shopOrder.id });
        orderIds.push(requireDefined(order?.id, "order"));
        await db.transaction((tx) =>
          reserveEditionsForCheckoutOrder(
            tx as unknown as Database,
            {
              orderId: requireDefined(order?.id, "order"),
              reservedUntil: new Date(Date.now() + 60_000),
              expandedLines: [{ artworkId: artwork.artworkId, unitPricePence: 42_000 }],
            },
            events,
          ),
        );
      }),
    );
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(3);
    const refused = attempts.filter((attempt) => attempt.status === "rejected");
    expect(refused).toHaveLength(3);
    for (const attempt of refused) {
      expect((attempt as PromiseRejectedResult).reason).toBeInstanceOf(ShopApiError);
    }
    const reserved = await db
      .select({ stockRef: shopEdition.stockRef })
      .from(shopEdition)
      .where(
        and(
          eq(shopEdition.artworkId, artwork.artworkId),
          eq(shopEdition.listingStatus, "reserved"),
        ),
      );
    expect(reserved.map((row) => row.stockRef).sort()).toEqual([1, 2, 3]);
    // Leave no order on unnumbered prints behind: the migration suites roll back afterwards.
    await db
      .update(shopEdition)
      .set({ listingStatus: "authorised", reservedByOrderId: null })
      .where(eq(shopEdition.artworkId, artwork.artworkId));
    await db.delete(shopOrderLine).where(inArray(shopOrderLine.orderId, orderIds));
    await db.delete(shopOrder).where(inArray(shopOrder.id, orderIds));
  });

  it("gives the original's buyer every buyer print of the runs made from it", async () => {
    const { artistId } = await artist("original");
    const original = await newArtwork("the-original", null, { artistId });
    const run = await newArtwork(
      "from-original",
      {
        spec: { type: "custom_limited", size: 30, allocation: { buyer: 12, artist: 12, lax: 6 } },
      },
      { artistId, sourceOriginalArtworkId: original.artworkId },
    );
    const [buyer] = await db
      .insert(shopParty)
      .values({ displayName: `Buyer ${integrationSuffix("b")}`, kind: "person" })
      .returning({ id: shopParty.id });
    const buyerPartyId = requireDefined(buyer?.id, "buyer");
    await ensureLaxShopParty(db);
    const sales = createDrizzleOriginalSaleWriter({
      db,
      uow: createDrizzleShopUnitOfWork(db, "off"),
      invoiceGateway: {
        createAndFinalizeOriginalSaleInvoice: async () => {
          throw new Error("not used");
        },
      },
      domainEventMode: "off",
    });
    const { originalSaleId } = await sales.createReservation({
      artworkId: original.artworkId,
      buyerPartyId,
      salePricePence: 1_200_000,
      actorSubjectId: ACTOR,
    });
    await db
      .update(shopOriginalSale)
      .set({ status: "invoiced" })
      .where(eq(shopOriginalSale.id, originalSaleId));
    await sales.completePaidAndAssign({
      originalSaleId,
      stripeInvoiceId: "in_test",
      paidAt: new Date(),
    });
    const owned = await db
      .select({ stockRef: shopEdition.stockRef })
      .from(shopEdition)
      .where(
        and(eq(shopEdition.artworkId, run.artworkId), eq(shopEdition.ownerPartyId, buyerPartyId)),
      );
    expect(owned).toHaveLength(12);
  });

  it("transfers held prints not yet sold to the collector when the original sells, once", async () => {
    const { artistId } = await artist("held-original");
    const original = await newArtwork("held-the-original", null, { artistId });
    const run = await newArtwork(
      "held-open",
      {
        spec: { type: "open", ratio: { buyer: 10, artist: 10, lax: 4 } },
        firstBatch: { quantity: 10, custody: "unprinted" },
      },
      { artistId, sourceOriginalArtworkId: original.artworkId },
    );
    const prints = () =>
      db
        .select({
          id: shopEdition.id,
          stockRef: shopEdition.stockRef,
          allocation: shopEdition.allocation,
          heldForBuyer: shopEdition.heldForBuyer,
          ended: shopEdition.collectorHoldEndedAt,
          ownerPartyId: shopEdition.ownerPartyId,
          listingStatus: shopEdition.listingStatus,
        })
        .from(shopEdition)
        .where(eq(shopEdition.artworkId, run.artworkId))
        .orderBy(shopEdition.stockRef);
    // 10 prints at 10 / 10 / 4: the collector's 4 (OE-0001 to OE-0004) held by LAX, on sale.
    const before = await prints();
    expect(before.filter((p) => p.heldForBuyer).map((p) => p.stockRef)).toEqual([1, 2, 3, 4]);
    expect(
      before.filter((p) => p.heldForBuyer).every((p) => p.listingStatus === "authorised"),
    ).toBe(true);
    // LAX sold OE-0001 while held; OE-0002 and OE-0003 are in two unpaid checkouts when the
    // original sells.
    await db
      .update(shopEdition)
      .set({ listingStatus: "sold" })
      .where(and(eq(shopEdition.artworkId, run.artworkId), eq(shopEdition.stockRef, 1)));
    await db
      .update(shopArtwork)
      .set({ publishedAt: new Date() })
      .where(eq(shopArtwork.id, run.artworkId));
    const checkoutEvents = createShopDomainEventPublisher("off");
    const checkout = async (label: string) => {
      const [order] = await db
        .insert(shopOrder)
        .values({
          identitySubjectId: `subject-held-${label}-${Date.now()}`,
          fulfilment: "collect_brunswick",
          merchandiseSubtotalPence: 42_000,
          fulfilmentSurchargePence: 0,
          totalPence: 42_000,
          idempotencyKey: `idem-held-${integrationSuffix(label)}`,
          status: "pending_payment",
        })
        .returning({ id: shopOrder.id });
      const orderId = requireDefined(order?.id, "order");
      await db.transaction((tx) =>
        reserveEditionsForCheckoutOrder(
          tx as unknown as Database,
          {
            orderId,
            reservedUntil: new Date(Date.now() + 60_000),
            expandedLines: [{ artworkId: run.artworkId, unitPricePence: 42_000 }],
          },
          checkoutEvents,
        ),
      );
      return orderId;
    };
    const abandonedOrderId = await checkout("abandoned");
    const paidOrderId = await checkout("paid");
    const reservedBy = async (orderId: string) => {
      const [row] = await db
        .select({ stockRef: shopEdition.stockRef })
        .from(shopEdition)
        .where(eq(shopEdition.reservedByOrderId, orderId));
      return row?.stockRef;
    };
    expect(await reservedBy(abandonedOrderId)).toBe(2);
    expect(await reservedBy(paidOrderId)).toBe(3);
    const heldBefore = await prints();

    const [buyer] = await db
      .insert(shopParty)
      .values({ displayName: `Collector ${integrationSuffix("c")}`, kind: "person" })
      .returning({ id: shopParty.id });
    const buyerPartyId = requireDefined(buyer?.id, "collector");
    const sales = createDrizzleOriginalSaleWriter({
      db,
      uow: createDrizzleShopUnitOfWork(db, "off"),
      invoiceGateway: {
        createAndFinalizeOriginalSaleInvoice: async () => {
          throw new Error("not used");
        },
      },
      domainEventMode: "off",
    });
    const { originalSaleId } = await sales.createReservation({
      artworkId: original.artworkId,
      buyerPartyId,
      salePricePence: 900_000,
      actorSubjectId: ACTOR,
    });
    await db
      .update(shopOriginalSale)
      .set({ status: "invoiced" })
      .where(eq(shopOriginalSale.id, originalSaleId));
    await sales.completePaidAndAssign({
      originalSaleId,
      stripeInvoiceId: "in_held",
      paidAt: new Date(),
    });

    const after = await prints();
    const at = (ref: number) =>
      requireDefined(
        after.find((p) => p.stockRef === ref),
        `OE-${ref}`,
      );
    // Sold: LAX's, the hold ended.
    expect(at(1)).toMatchObject({ allocation: "lax", heldForBuyer: false });
    expect(at(1).ended).not.toBeNull();
    // In an unpaid checkout: not sold, so still held for the collector, in its checkout.
    for (const ref of [2, 3]) {
      expect(at(ref)).toMatchObject({
        allocation: "lax",
        heldForBuyer: true,
        ended: null,
        listingStatus: "reserved",
      });
    }
    // Not yet sold: the collector's, off LAX's sale for them to offer.
    expect(at(4)).toMatchObject({
      allocation: "original_buyer_entitlement",
      heldForBuyer: false,
      ownerPartyId: buyerPartyId,
      listingStatus: "not_authorised",
    });
    // Every other print is untouched.
    expect(after.filter((p) => p.stockRef > 4)).toEqual(heldBefore.filter((p) => p.stockRef > 4));
    const transferAudit = () =>
      db
        .select({ afterJson: shopAdminAudit.afterJson, actor: shopAdminAudit.actorSubjectId })
        .from(shopAdminAudit)
        .where(
          and(
            eq(shopAdminAudit.targetId, run.artworkId),
            eq(shopAdminAudit.action, "transfer_held_prints_to_collector"),
          ),
        )
        .orderBy(shopAdminAudit.createdAt);
    const audit = await db
      .select({ afterJson: shopAdminAudit.afterJson })
      .from(shopAdminAudit)
      .where(
        and(
          eq(shopAdminAudit.targetId, run.artworkId),
          eq(shopAdminAudit.action, "transfer_held_prints_to_collector"),
        ),
      );
    expect(audit).toHaveLength(1);
    expect(JSON.parse(audit[0]?.afterJson ?? "{}")).toMatchObject({
      originalSaleId,
      transferredStockRefs: [4],
      keptByLaxStockRefs: [1],
      awaitingOrderStockRefs: [2, 3],
    });
    const mirror = await db
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.aggregateId, run.artworkId),
          eq(domainEvent.eventType, "shop.editions.allocated"),
        ),
      );
    const mirrorBefore = mirror.length;
    expect(mirrorBefore).toBeGreaterThan(0);

    // Idempotent: again, and the sale replayed, change nothing and write nothing.
    const again = await db.transaction((tx) =>
      transferHeldPrintsToCollector(tx as unknown as Database, {
        originalSaleId,
        originalArtworkId: original.artworkId,
        buyerPartyId,
        runArtworkIds: [run.artworkId],
        domainEventMode: "off",
      }),
    );
    expect(again).toEqual({ runs: [] });
    await sales.completePaidAndAssign({
      originalSaleId,
      stripeInvoiceId: "in_held",
      paidAt: new Date(),
    });
    expect(await prints()).toEqual(after);
    expect(await transferAudit()).toHaveLength(1);

    // The abandoned checkout is cancelled: OE-0002 was never sold, so it goes to the collector.
    await cancelShopCheckoutSession(db, {
      eventId: `evt-held-cancel-${integrationSuffix("x")}`,
      orderId: abandonedOrderId,
    });
    const released = requireDefined(
      (await prints()).find((p) => p.stockRef === 2),
      "OE-0002",
    );
    expect(released).toMatchObject({
      allocation: "original_buyer_entitlement",
      heldForBuyer: false,
      ownerPartyId: buyerPartyId,
      listingStatus: "not_authorised",
    });
    expect(released.ended).not.toBeNull();
    // The other checkout is paid: OE-0003 is sold, so it stays LAX's and its hold ends.
    await db.transaction(async (tx) => {
      await tx
        .update(shopEdition)
        .set({ listingStatus: "sold", reservedByOrderId: null, reservedUntil: null })
        .where(eq(shopEdition.reservedByOrderId, paidOrderId));
      const [line] = await tx
        .select({ editionId: shopOrderLine.editionId })
        .from(shopOrderLine)
        .where(eq(shopOrderLine.orderId, paidOrderId));
      await settleCollectorHoldsForPrints(tx as unknown as Database, {
        editionIds: [requireDefined(line?.editionId, "paid print")],
        actorSubjectId: "system:stripe-webhook",
        capability: "order.write",
        events: checkoutEvents,
      });
    });
    const paid = requireDefined(
      (await prints()).find((p) => p.stockRef === 3),
      "OE-0003",
    );
    expect(paid).toMatchObject({ allocation: "lax", heldForBuyer: false, listingStatus: "sold" });
    expect(paid.ended).not.toBeNull();
    const settled = await transferAudit();
    expect(settled.map((row) => JSON.parse(row.afterJson ?? "{}"))).toMatchObject([
      { transferredStockRefs: [4], keptByLaxStockRefs: [1], awaitingOrderStockRefs: [2, 3] },
      { originalSaleId, transferredStockRefs: [2], keptByLaxStockRefs: [] },
      { originalSaleId, transferredStockRefs: [], keptByLaxStockRefs: [3] },
    ]);
    // Settling the same prints again changes and audits nothing.
    const settledAgain = await db.transaction((tx) =>
      settleCollectorHoldsForPrints(tx as unknown as Database, {
        editionIds: heldBefore.map((p) => p.id),
        actorSubjectId: ACTOR,
        capability: "order.write",
        events: checkoutEvents,
      }),
    );
    expect(settledAgain).toEqual({ runs: [] });
    expect(await transferAudit()).toHaveLength(3);
    const ordersOfRun = [abandonedOrderId, paidOrderId];
    await db.delete(shopOrderLine).where(inArray(shopOrderLine.orderId, ordersOfRun));
    await db.delete(shopOrder).where(inArray(shopOrder.id, ordersOfRun));

    // From now on the collector's part is theirs as it is made.
    const next = await setup().services.stock.add({
      artworkId: run.artworkId,
      batch: { quantity: 3, custodyStatus: "unprinted", storageLocation: null },
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    expect(next.heldForBuyerCount).toBe(0);
    const batches = await db
      .select({
        buyer: shopEditionStockBatch.buyerCount,
        held: shopEditionStockBatch.heldForBuyerCount,
      })
      .from(shopEditionStockBatch)
      .where(eq(shopEditionStockBatch.artworkId, run.artworkId));
    expect(batches.reduce((sum, b) => sum + b.buyer + b.held, 0)).toBe(next.buyerCount + 4);
  });

  it("transfers a batch added while the original's sale is being assigned", async () => {
    const { artistId } = await artist("race-original");
    const original = await newArtwork("race-the-original", null, { artistId });
    const run = await newArtwork(
      "race-open",
      {
        spec: { type: "open", ratio: { buyer: 10, artist: 10, lax: 4 } },
        firstBatch: { quantity: 4, custody: "unprinted" },
      },
      { artistId, sourceOriginalArtworkId: original.artworkId },
    );
    const [buyer] = await db
      .insert(shopParty)
      .values({ displayName: `Collector ${integrationSuffix("race")}`, kind: "person" })
      .returning({ id: shopParty.id });
    const buyerPartyId = requireDefined(buyer?.id, "collector");
    const sales = createDrizzleOriginalSaleWriter({
      db,
      uow: createDrizzleShopUnitOfWork(db, "off"),
      invoiceGateway: {
        createAndFinalizeOriginalSaleInvoice: async () => {
          throw new Error("not used");
        },
      },
      domainEventMode: "off",
    });
    const { originalSaleId } = await sales.createReservation({
      artworkId: original.artworkId,
      buyerPartyId,
      salePricePence: 900_000,
      actorSubjectId: ACTOR,
    });
    await db
      .update(shopOriginalSale)
      .set({ status: "invoiced" })
      .where(eq(shopOriginalSale.id, originalSaleId));

    // A batch transaction that stops after it has read "no collector yet", before it inserts.
    let collectorRead: () => void = () => {};
    const readCollector = new Promise<void>((resolve) => {
      collectorRead = resolve;
    });
    let releaseBatch: () => void = () => {};
    const batchMayInsert = new Promise<void>((resolve) => {
      releaseBatch = resolve;
    });
    const editionRuns = createDrizzleEditionRunUnitOfWork(createDrizzleShopUnitOfWork(db, "off"));
    const gated: typeof editionRuns = {
      bind: editionRuns.bind,
      run: (fn) =>
        editionRuns.run((tx) =>
          fn({
            ...tx,
            runs: {
              ...tx.runs,
              findCollector: async (artworkId) => {
                const found = await tx.runs.findCollector(artworkId);
                collectorRead();
                await batchMayInsert;
                return found;
              },
            },
          }),
        ),
    };
    const { stock } = createEditionRunServices({
      uow: gated,
      clock: { now: () => new Date() },
    });
    const batch = stock.add({
      artworkId: run.artworkId,
      batch: { quantity: 10, custodyStatus: "unprinted", storageLocation: null },
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    await readCollector;

    // The sale is assigned meanwhile. It waits for the run's lock instead of finishing first.
    let saleDone = false;
    const sale = sales
      .completePaidAndAssign({ originalSaleId, stripeInvoiceId: "in_race", paidAt: new Date() })
      .finally(() => {
        saleDone = true;
      });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(saleDone).toBe(false);
    releaseBatch();
    const added = await batch;
    await sale;

    // The batch committed first with its collector part held; the sale then saw and moved it.
    expect(added.heldForBuyerCount).toBeGreaterThan(0);
    const rows = await db
      .select({
        stockRef: shopEdition.stockRef,
        allocation: shopEdition.allocation,
        heldForBuyer: shopEdition.heldForBuyer,
        ownerPartyId: shopEdition.ownerPartyId,
      })
      .from(shopEdition)
      .where(eq(shopEdition.artworkId, run.artworkId));
    expect(rows.filter((row) => row.heldForBuyer)).toEqual([]);
    const collectorPrints = rows.filter(
      (row) => row.allocation === "original_buyer_entitlement" && row.ownerPartyId === buyerPartyId,
    );
    // Every held print of both batches: the first batch's part and the racing batch's part.
    const [heldTotal] = await db
      .select({
        held: sql<number>`sum(${shopEditionStockBatch.heldForBuyerCount})::int`,
      })
      .from(shopEditionStockBatch)
      .where(eq(shopEditionStockBatch.artworkId, run.artworkId));
    expect(collectorPrints).toHaveLength(requireDefined(heldTotal?.held, "held"));
    expect(collectorPrints.length).toBeGreaterThanOrEqual(added.heldForBuyerCount);
  });

  it("starts a new ratio period in Postgres when an open run's ratio changes", async () => {
    const { services } = setup();
    const artwork = await newArtwork("period", {
      spec: { type: "open", ratio: { buyer: 10, artist: 10, lax: 4 } },
      firstBatch: { quantity: 7, custody: "unprinted" },
    });
    const period = async () => {
      const [row] = await db
        .select({ period: shopArtwork.openRatioPeriod })
        .from(shopArtwork)
        .where(eq(shopArtwork.id, artwork.artworkId));
      return row?.period;
    };
    expect(await period()).toBe(0);
    const replace = async (ratio: { buyer: number; artist: number; lax: number }) =>
      services.runs.replace({
        actorSubjectId: ACTOR,
        idempotencyKey: key(),
        artworkId: artwork.artworkId,
        run: { type: "open", ratio },
        proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
        expectedVersion: (await detail(artwork.artworkId)).version,
      });
    await replace({ buyer: 0, artist: 1, lax: 1 });
    expect(await period()).toBe(1);
    // The same ratio again starts nothing.
    await replace({ buyer: 0, artist: 1, lax: 1 });
    expect(await period()).toBe(1);
    const next = await services.stock.add({
      artworkId: artwork.artworkId,
      batch: { quantity: 4, custodyStatus: "unprinted", storageLocation: null },
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    // Counted from the change: 2 artist, 2 LAX, whatever the first 7 gave.
    expect(next).toMatchObject({
      buyerCount: 0,
      heldForBuyerCount: 0,
      artistCount: 2,
      laxCount: 2,
    });
    const batches = await db
      .select({ period: shopEditionStockBatch.ratioPeriod })
      .from(shopEditionStockBatch)
      .where(eq(shopEditionStockBatch.artworkId, artwork.artworkId))
      .orderBy(shopEditionStockBatch.firstStockRef);
    expect(batches.map((b) => b.period)).toEqual([0, 1]);
  });
});
