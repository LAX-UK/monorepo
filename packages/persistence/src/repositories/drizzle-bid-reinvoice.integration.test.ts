import { randomUUID } from "node:crypto";
import { laxReference } from "@auction/accounting-domain";
import { closeDb, createDb } from "@auction/db";
import {
  bid,
  bidIdentityDirectory,
  bidInvoice,
  bidInvoiceLine,
  buyerDefault,
  domainEvent,
  legalEntity,
  lot,
  lotFulfilment,
  lotReoffer,
  payment,
  saleSellerTerms,
  sellerConsent,
  user,
} from "@auction/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DrizzleBidReinvoiceReader,
  DrizzleBidReinvoiceRepository,
} from "./drizzle-bid-reinvoice.repository.js";
import { DrizzleLotReofferRepository } from "./drizzle-lot-reoffer.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const raisedAt = new Date("2026-12-22T10:00:00.000Z");
const dueAt = new Date("2026-12-30T23:59:59.999Z");

describe.skipIf(!HAS_DB)("re-invoice after a credit note (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleBidReinvoiceReader(db);
  const repository = new DrizzleBidReinvoiceRepository(db);

  const staffId = `ri-staff-${randomUUID()}`;
  const buyerId = `ri-buyer-${randomUUID()}`;
  const rivalId = `ri-rival-${randomUUID()}`;
  const buyerEntity = randomUUID();
  const rivalEntity = randomUUID();
  const sellerEntity = randomUUID();
  const lotIds: string[] = [];
  const documentIds: string[] = [];

  const run = (invoiceId: string, mode: "dry_run" | "test_org" | "live" | null = "dry_run") =>
    repository.reinvoice({
      creditedInvoiceId: invoiceId,
      actorUserId: staffId,
      reason: "The buyer paid the day after the default",
      booksMode: mode,
      raisedAt,
      dueAt,
    });

  /** A defaulted sale: ended lot with no buyer, its invoice cancelled, one issued credit note. */
  async function defaultedSale(options: { credit?: number | null; lotStatus?: string } = {}) {
    const lotId = randomUUID();
    lotIds.push(lotId);
    await db.insert(lot).values({
      id: lotId,
      title: `Re-invoice ${lotId.slice(0, 4)}`,
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      currentPrice: "1000.00",
      minBidIncrement: "10.00",
      startTime: new Date("2026-10-01T10:00:00Z"),
      endTime: new Date("2026-10-10T10:00:00Z"),
      status: (options.lotStatus ?? "ended") as "ended",
      sellerLegalEntityId: sellerEntity,
      winnerId: null,
      buyerLegalEntityId: null,
    });
    await db.insert(bid).values([
      { lotId, bidderId: buyerId, buyerLegalEntityId: buyerEntity, amount: "1000.00" },
      { lotId, bidderId: rivalId, buyerLegalEntityId: rivalEntity, amount: "900.00" },
    ]);
    const [invoice] = await db
      .insert(bidInvoice)
      .values({
        lotId,
        buyerLegalEntityId: buyerEntity,
        sellerLegalEntityId: sellerEntity,
        totalPence: 120_000,
        raisedAt: new Date("2026-10-11T10:00:00Z"),
        dueAt: new Date("2026-10-18T22:59:59Z"),
        pricingPolicyId: "policy-1",
        number: `INV-${lotId.slice(0, 6)}`,
        voidedAt: new Date("2026-10-20T10:00:00Z"),
      })
      .returning();
    if (!invoice) throw new Error("invoice");
    await db.insert(bidInvoiceLine).values([
      {
        invoiceId: invoice.id,
        position: 1,
        kind: "hammer",
        label: "Hammer price",
        amountPence: 100_000,
      },
      {
        invoiceId: invoice.id,
        position: 2,
        kind: "buyers_premium",
        label: "Buyer's premium",
        ratePercent: "20",
        amountPence: 20_000,
      },
    ]);
    const [paid] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId,
        buyerLegalEntityId: buyerEntity,
        sellerLegalEntityId: sellerEntity,
        amount: "1200.00",
        platformFee: "0.00",
        status: "cancelled",
        invoiceId: invoice.id,
      })
      .returning();
    if (!paid) throw new Error("payment");
    await db.insert(saleSellerTerms).values({
      paymentId: paid.id,
      lotId,
      sellerLegalEntityId: sellerEntity,
      basis: "lax_owned",
      hammerPence: 100_000,
      premiumPence: 20_000,
      ruleVersion: "test-1",
    });
    await db.insert(buyerDefault).values({
      lotId,
      paymentId: paid.id,
      buyerId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      hammerPrice: "1000.00",
      wonAt: new Date("2026-10-10T10:00:00Z"),
      reason: "No payment",
      outcome: "returned_to_inventory",
      actorUserId: staffId,
    });
    await db.insert(lotFulfilment).values({ lotId, paymentId: paid.id, status: "cancelled" });
    const credit = options.credit === undefined ? 120_000 : options.credit;
    if (credit !== null) await issuedCreditNote(invoice.id, credit);
    return { lotId, invoiceId: invoice.id, paymentId: paid.id };
  }

  async function issuedCreditNote(invoiceId: string, grossPence: number) {
    const invoiceReference = laxReference("bid", "invoice", invoiceId.toLowerCase());
    if (!invoiceReference.ok) throw new Error("reference");
    const id = randomUUID();
    documentIds.push(id);
    await db.execute(sql`
      insert into accounting_document
        (id, product, legal_entity, kind, lax_reference, source_event_ref, payload,
         net_pence, vat_pence, gross_pence, state, provider, target_provider, target_mode,
         provider_id, provider_number, attempts)
      values
        (${id}, 'bid', 'london_auction_xchange', 'credit_note', ${`LAX-BID-CN-dft-${invoiceId}`},
         ${`test:${id}`}, ${JSON.stringify({ invoiceReference: invoiceReference.value })}::jsonb,
         ${grossPence}, 0, ${grossPence}, 'issued', 'books', 'books', 'dry_run',
         ${`books-${id}`}, ${`CN-${id.slice(0, 6)}`}, 1)`);
  }

  beforeAll(async () => {
    for (const id of [staffId, buyerId, rivalId]) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db
        .insert(bidIdentityDirectory)
        .values({
          subjectId: id,
          email: `${id}@integration.test`,
          name: id,
          identityCreatedAt: new Date(),
        })
        .onConflictDoNothing();
    }
    for (const [id, kind, subkind] of [
      [buyerEntity, "individual", "private_collector"],
      [rivalEntity, "individual", "private_collector"],
      [sellerEntity, "organisation", "gallery"],
    ] as const) {
      await db.insert(legalEntity).values({
        id,
        displayName: `Entity ${id.slice(0, 4)}`,
        kind,
        subkind,
        createdByUserId: staffId,
        status: "approved",
      });
    }
  });

  afterAll(async () => {
    const invoices = await db
      .select({ id: bidInvoice.id })
      .from(bidInvoice)
      .where(inArray(bidInvoice.lotId, lotIds));
    const invoiceIds = invoices.map((i) => i.id);
    if (invoiceIds.length > 0) {
      await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, invoiceIds));
    }
    if (documentIds.length > 0)
      await db.execute(
        sql`delete from accounting_document where id in (${sql.join(
          documentIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`,
      );
    await db.delete(lotReoffer).where(inArray(lotReoffer.lotId, lotIds));
    await db.delete(sellerConsent).where(inArray(sellerConsent.lotId, lotIds));
    await db.delete(buyerDefault).where(inArray(buyerDefault.lotId, lotIds));
    await db.delete(lotFulfilment).where(inArray(lotFulfilment.lotId, lotIds));
    await db.delete(saleSellerTerms).where(inArray(saleSellerTerms.lotId, lotIds));
    await db.delete(payment).where(inArray(payment.lotId, lotIds));
    // Follow-ups reference the credited invoice, so they go first.
    await db
      .delete(bidInvoice)
      .where(and(inArray(bidInvoice.lotId, lotIds), sql`follows_invoice_id is not null`));
    await db.delete(bidInvoice).where(inArray(bidInvoice.lotId, lotIds));
    await db.delete(bid).where(inArray(bid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db
      .delete(legalEntity)
      .where(inArray(legalEntity.id, [buyerEntity, rivalEntity, sellerEntity]));
    const users = [staffId, buyerId, rivalId];
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, users));
    await db.delete(user).where(inArray(user.id, users));
    await closeDb(db);
  });

  it("reads a fully credited, cancelled invoice on a free lot as ready", async () => {
    const s = await defaultedSale();
    const view = await reader.read(s.invoiceId, "dry_run");
    expect(view?.facts).toMatchObject({
      invoice: { cancelled: true, totalPence: 120_000 },
      creditedPence: 120_000,
      followedByInvoiceId: null,
      lot: "free",
    });
    // Credit notes count in the mode Bid is aimed at and no other.
    expect((await reader.read(s.invoiceId, "live"))?.facts.creditedPence).toBe(0);
    expect((await reader.read(s.invoiceId, null))?.facts.creditedPence).toBe(0);
  });

  it("raises one new invoice that follows the credited one and leaves the credited one alone", async () => {
    const s = await defaultedSale();
    const outcome = await run(s.invoiceId);
    expect(outcome.kind).toBe("raised");
    if (outcome.kind !== "raised") return;

    const [credited] = await db.select().from(bidInvoice).where(eq(bidInvoice.id, s.invoiceId));
    expect(credited?.voidedAt).not.toBeNull();
    expect(credited?.followsInvoiceId).toBeNull();

    const [created] = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.id, outcome.newInvoiceId));
    expect(created).toMatchObject({
      lotId: s.lotId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      totalPence: 120_000,
      followsInvoiceId: s.invoiceId,
      voidedAt: null,
      pricingPolicyId: "policy-1",
      number: null,
    });
    expect(created?.raisedAt).toEqual(raisedAt);
    expect(created?.dueAt).toEqual(dueAt);
    const lines = await db
      .select()
      .from(bidInvoiceLine)
      .where(eq(bidInvoiceLine.invoiceId, outcome.newInvoiceId))
      .orderBy(bidInvoiceLine.position);
    expect(lines.map((l) => [l.kind, l.amountPence])).toEqual([
      ["hammer", 100_000],
      ["buyers_premium", 20_000],
    ]);

    // The buyer's payment for it is waiting, and the seller's terms came with it.
    const [paid] = await db.select().from(payment).where(eq(payment.id, outcome.paymentId));
    expect(paid).toMatchObject({ invoiceId: outcome.newInvoiceId, status: "pending", buyerId });
    expect(Number(paid?.amount)).toBe(1200);
    const [terms] = await db
      .select()
      .from(saleSellerTerms)
      .where(eq(saleSellerTerms.paymentId, outcome.paymentId));
    expect(terms).toMatchObject({ basis: "lax_owned", hammerPence: 100_000 });
    // The cancelled invoice's payment stays cancelled.
    const [old] = await db.select().from(payment).where(eq(payment.id, s.paymentId));
    expect(old?.status).toBe("cancelled");

    // The sale is taken up again for the same buyer.
    const [lotRow] = await db.select().from(lot).where(eq(lot.id, s.lotId));
    expect(lotRow).toMatchObject({
      winnerId: buyerId,
      buyerLegalEntityId: buyerEntity,
      status: "ended",
    });
    const bids = await db.select().from(bid).where(eq(bid.lotId, s.lotId));
    expect(bids.filter((b) => b.isWinning).map((b) => b.bidderId)).toEqual([buyerId]);
    const [fulfilment] = await db
      .select()
      .from(lotFulfilment)
      .where(eq(lotFulfilment.lotId, s.lotId));
    expect(fulfilment).toMatchObject({ status: "awaiting_payment", paymentId: outcome.paymentId });

    // The books hear of the new invoice by its own reference, and the audit trail names who.
    const events = await db
      .select()
      .from(domainEvent)
      .where(eq(domainEvent.aggregateId, outcome.newInvoiceId))
      .orderBy(domainEvent.id);
    expect(events.map((e) => e.eventType)).toEqual(["invoice.raised", "invoice.reinvoiced"]);
    expect(events[0]?.payload).toMatchObject({ invoiceId: outcome.newInvoiceId, lotId: s.lotId });
    expect(events[1]).toMatchObject({ actorUserId: staffId });
    expect(events[1]?.payload).toMatchObject({
      creditedInvoiceId: s.invoiceId,
      newInvoiceId: outcome.newInvoiceId,
      key: `reinvoice:${s.invoiceId}`,
      reason: "The buyer paid the day after the default",
    });
    const credits = await db.execute<{ n: string }>(
      sql`select count(*)::text as n from accounting_document where kind = 'credit_note' and state = 'issued' and lax_reference like ${`%${s.invoiceId}`}`,
    );
    expect(credits.rows[0]?.n).toBe("1");
  });

  it("refuses a second request once an invoice follows, and the reader says so", async () => {
    const s = await defaultedSale();
    const first = await run(s.invoiceId);
    expect(first.kind).toBe("raised");
    const again = await run(s.invoiceId);
    expect(again).toMatchObject({ kind: "refused", code: "already_followed" });
    const view = await reader.read(s.invoiceId, "dry_run");
    expect(view?.followedBy?.invoiceId).toBe(first.kind === "raised" ? first.newInvoiceId : "");
    const followers = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
    expect(followers).toHaveLength(1);
  });

  it("raises one invoice when the same request is submitted twice at once", async () => {
    const s = await defaultedSale();
    const results = await Promise.all([run(s.invoiceId), run(s.invoiceId), run(s.invoiceId)]);
    expect(results.filter((r) => r.kind === "raised")).toHaveLength(1);
    expect(results.filter((r) => r.kind === "refused")).toHaveLength(2);
    const followers = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
    expect(followers).toHaveLength(1);
    const payments = await db
      .select()
      .from(payment)
      .where(and(eq(payment.lotId, s.lotId), eq(payment.status, "pending")));
    expect(payments).toHaveLength(1);
  });

  it("refuses when the credit note is not issued, covers only part, or is in another mode", async () => {
    const none = await defaultedSale({ credit: null });
    expect(await run(none.invoiceId)).toMatchObject({ kind: "refused", code: "not_credited" });
    const part = await defaultedSale({ credit: 50_000 });
    expect(await run(part.invoiceId)).toMatchObject({ kind: "refused", code: "partly_credited" });
    const full = await defaultedSale();
    expect(await run(full.invoiceId, "live")).toMatchObject({
      kind: "refused",
      code: "not_credited",
    });
    expect(await run(full.invoiceId, null)).toMatchObject({
      kind: "refused",
      code: "not_credited",
    });
    for (const s of [none, part, full]) {
      const followers = await db
        .select()
        .from(bidInvoice)
        .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
      expect(followers).toHaveLength(0);
    }
  });

  it("will not invoice from records that disagree about the buyer, and leaves nothing behind", async () => {
    const s = await defaultedSale();
    await db
      .update(payment)
      .set({ buyerLegalEntityId: rivalEntity })
      .where(eq(payment.id, s.paymentId));
    await expect(run(s.invoiceId)).rejects.toThrow(/does not agree/);
    const followers = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
    expect(followers).toHaveLength(0);
    const [lotRow] = await db.select().from(lot).where(eq(lot.id, s.lotId));
    expect(lotRow?.winnerId).toBeNull();
  });

  it("refuses an invoice that still stands", async () => {
    const s = await defaultedSale();
    await db.update(bidInvoice).set({ voidedAt: null }).where(eq(bidInvoice.id, s.invoiceId));
    expect(await run(s.invoiceId)).toMatchObject({ kind: "refused", code: "not_cancelled" });
  });

  it("refuses a lot that went back to inventory, has an open offer, or was sold again", async () => {
    const inventory = await defaultedSale({ lotStatus: "draft" });
    expect(await run(inventory.invoiceId)).toMatchObject({
      kind: "refused",
      code: "lot_returned_to_inventory",
    });

    const offered = await defaultedSale();
    const [def] = await db
      .select({ id: buyerDefault.id })
      .from(buyerDefault)
      .where(eq(buyerDefault.lotId, offered.lotId));
    const [rivalBid] = await db
      .select({ id: bid.id })
      .from(bid)
      .where(and(eq(bid.lotId, offered.lotId), eq(bid.bidderId, rivalId)));
    await db.transaction((tx) =>
      new DrizzleLotReofferRepository().create(tx, {
        lotId: offered.lotId,
        buyerDefaultId: def?.id as string,
        sequence: 1,
        offeredUserId: rivalId,
        offeredLegalEntityId: rivalEntity,
        sourceBidId: rivalBid?.id as string,
        amountPence: 90_000,
        status: "awaiting_seller",
        sellerLegalEntityId: sellerEntity,
        consent: {
          status: "requested",
          channel: null,
          terms: {
            amountPence: 90_000,
            originalHammerPence: 100_000,
            proceedsAtOfferPence: 72_000,
            proceedsAtOriginalPence: 80_000,
            reservePence: null,
          },
          requestedAt: new Date("2026-11-10T10:00:00Z"),
          dueAt: new Date("2026-11-13T17:00:00Z"),
        },
        createdBy: staffId,
      }),
    );
    expect(await run(offered.invoiceId)).toMatchObject({ kind: "refused", code: "offer_open" });

    const sold = await defaultedSale();
    await db
      .update(lot)
      .set({ winnerId: rivalId, buyerLegalEntityId: rivalEntity })
      .where(eq(lot.id, sold.lotId));
    expect(await run(sold.invoiceId)).toMatchObject({ kind: "refused", code: "sold_again" });
    expect(await run(randomUUID())).toEqual({ kind: "not_found" });
  });

  it("is stopped by the database too: one credited invoice cannot have two followers or follow itself", async () => {
    const s = await defaultedSale();
    const made = await run(s.invoiceId);
    expect(made.kind).toBe("raised");
    const row = {
      lotId: s.lotId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      totalPence: 120_000,
      raisedAt,
      dueAt,
    };
    await expect(
      db.insert(bidInvoice).values({ ...row, followsInvoiceId: s.invoiceId }),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`update bid_invoice set follows_invoice_id = id where id = ${s.invoiceId}`),
    ).rejects.toThrow();
  });
});
