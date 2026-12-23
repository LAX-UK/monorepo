import { randomUUID } from "node:crypto";
import { type DestinationBinding, laxReference } from "@auction/accounting-domain";
import { BID_ORG_ID, InMemoryAccounting } from "@auction/accounting-zoho-books/testing";
import { type Database, closeDb, createDb } from "@auction/db";
import {
  accountingDocument,
  bidIdentityDirectory,
  bidInvoice,
  bidUserProfile,
  directBankRefund,
  directBankRefundAudit,
  domainEvent,
  legalEntity,
  legalEntityInvoiceDetails,
  legalEntityMember,
  lot,
  paymentBankSource,
  user,
} from "@auction/db/schema";
import { SELLER_RULE_VERSION } from "@auction/domain";
import { InvoiceRaiser } from "@auction/finance-runtime";
import {
  DrizzleBidAccountingFactsReader,
  DrizzleBidInvoiceRepository,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import type { Lot } from "@auction/types";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { holdAccountingTablesLock } from "../../testing/accounting-tables-lock.js";
import { AccountingDirectBankRefund } from "./accounting-direct-bank-refund.service.js";
import type { SenderPorts } from "./accounting-dispatch.js";
import { AccountingProjection } from "./accounting-projection.service.js";
import { AccountingSender } from "./accounting-sender.service.js";

const OWNER_URL = process.env.DATABASE_URL;
const WORKER_URL = process.env.DATABASE_URL_WORKER;

const HAS_DB = Boolean(OWNER_URL);

const RAISED_AT = new Date("2031-11-12T14:05:00Z");
const REFUNDED_AT = new Date("2031-11-20T09:30:00Z");
type BooksMode = "dry_run" | "test_org" | "live";
const bound = (mode: BooksMode): DestinationBinding =>
  mode === "dry_run" ? {} : { [mode]: { bid: BID_ORG_ID } };
const log = { info: vi.fn(), warn: vi.fn() };

/** A buyer organisation (owner pays) and a seller. Fixture data only. */
async function seedBuyer(db: Database) {
  const tag = randomUUID().slice(0, 8);
  const buyerId = `books-refund-${tag}`;
  const sellerEntityId = randomUUID();
  const buyerEntityId = randomUUID();
  await db.insert(user).values({
    id: buyerId,
    name: `Buyer ${tag}`,
    email: `${buyerId}@integration.test`,
    emailVerified: true,
    createdAt: RAISED_AT,
    updatedAt: RAISED_AT,
  });
  await db
    .insert(bidUserProfile)
    .values({ userId: buyerId, createdAt: RAISED_AT, updatedAt: RAISED_AT });
  await db.insert(bidIdentityDirectory).values({
    subjectId: buyerId,
    email: `${buyerId}@integration.test`,
    name: `Buyer ${tag}`,
    identityCreatedAt: RAISED_AT,
  });
  await db.insert(legalEntity).values(
    [sellerEntityId, buyerEntityId].map((id) => ({
      id,
      displayName: `Display ${tag}`,
      legalName: id === buyerEntityId ? `Collector Ltd ${tag}` : null,
      kind: "organisation" as const,
      subkind: "gallery" as const,
      createdByUserId: buyerId,
      status: "approved" as const,
      createdAt: RAISED_AT,
      updatedAt: RAISED_AT,
    })),
  );
  await db.insert(legalEntityMember).values({
    legalEntityId: buyerEntityId,
    userId: buyerId,
    role: "owner",
    acceptedAt: RAISED_AT,
    createdAt: RAISED_AT,
  });
  await db
    .insert(legalEntityInvoiceDetails)
    .values({ legalEntityId: buyerEntityId, billingEmail: `accounts-${tag}@integration.test` });
  return { tag, buyerId, sellerEntityId, buyerEntityId };
}
type Buyer = Awaited<ReturnType<typeof seedBuyer>>;

/** One more lot the buyer won, its invoice raised through the one raiser (hammer + premium). */
async function wonAndRaised(db: Database, buyer: Buyer, hammerPence: number, premiumPence: number) {
  const lotId = randomUUID();
  await db.insert(lot).values({
    id: lotId,
    sellerLegalEntityId: buyer.sellerEntityId,
    title: `Study ${buyer.tag}`,
    images: [],
    auctionType: "english" as const,
    startingPrice: "100.00",
    currentPrice: (hammerPence / 100).toFixed(2),
    minBidIncrement: "10.00",
    startTime: new Date(RAISED_AT.getTime() - 86_400_000),
    endTime: RAISED_AT,
    status: "ended" as const,
    winnerId: buyer.buyerId,
    buyerLegalEntityId: buyer.buyerEntityId,
    createdAt: RAISED_AT,
    updatedAt: RAISED_AT,
  });
  const raiser = new InvoiceRaiser({
    invoices: new DrizzleBidInvoiceRepository(db),
    sales: null,
    now: () => RAISED_AT,
  });
  return raiser.raise({
    lot: {
      id: lotId,
      winnerId: buyer.buyerId,
      buyerLegalEntityId: buyer.buyerEntityId,
      sellerLegalEntityId: buyer.sellerEntityId,
    } as Lot,
    priced: {
      lines: [
        { kind: "hammer", label: "Hammer price", ratePercent: null, amountPence: hammerPence },
        {
          kind: "buyers_premium",
          label: "Buyer's premium",
          ratePercent: null,
          amountPence: premiumPence,
        },
      ],
      totalPence: hammerPence + premiumPence,
      policyId: null,
      existing: null,
    },
    payment: {
      lotId,
      paidByUserId: buyer.buyerId,
      buyerLegalEntityId: buyer.buyerEntityId,
      sellerLegalEntityId: buyer.sellerEntityId,
      platformFee: "0.00",
      stripePaymentIntentId: null,
    },
    sellerTerms: {
      basis: "held",
      heldReason: "no_agreement",
      lotId,
      sellerLegalEntityId: buyer.sellerEntityId,
      hammerPence,
      premiumPence,
      ruleVersion: SELLER_RULE_VERSION,
    },
  });
}

holdAccountingTablesLock({ beforeAll, afterAll });

describe.skipIf(!HAS_DB)(
  "Direct bank refunds recorded in Books (integration)",
  { timeout: 90_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const owner = createDb(OWNER_URL!);
    const worker = createDb(WORKER_URL || (OWNER_URL as string));
    const repos = createAccountingRepositories(worker, { now: () => new Date() });

    afterAll(async () => {
      await owner.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
      await closeDb(owner);
      await closeDb(worker);
    });

    beforeEach(async () => {
      await owner.execute(sql`
      update accounting_document
         set state = 'cancelled', lease_token = null, lease_expires_at = null, settles_at = null
       where state in ('pending', 'sending', 'failed', 'unknown')`);
      // Nothing recorded earlier is left for this worker to settle.
      await owner.execute(sql`
      update direct_bank_refund set books_outcome = 'refunded', books_settled_at = now(),
             books_rehearsal = false where status = 'recorded' and books_outcome is null`);
    });

    async function aimBooks(mode: BooksMode) {
      await owner.execute(sql`
      update accounting_source_setting
         set xero_mode = 'off', books_mode = case product when 'bid' then ${mode} else 'off' end`);
    }

    async function publish(
      eventType: string,
      aggregateId: string,
      payload: Record<string, unknown>,
      occurredAt = REFUNDED_AT,
    ) {
      const [event] = await owner
        .insert(domainEvent)
        .values({
          aggregateType: eventType.split(".")[0] as string,
          aggregateId,
          eventType,
          payload,
          producer: "apps/api",
          occurredAt,
        })
        .returning();
      if (!event) throw new Error("no event");
      return event;
    }

    function projection() {
      return new AccountingProjection({
        facts: new DrizzleBidAccountingFactsReader(worker),
        settings: repos.settingReader,
        registry: repos.registry,
        books: {
          lookup: repos.lookup,
          creditNotes: repos.creditNotes,
          transitions: repos.transitions,
        },
      });
    }

    function sender(mode: BooksMode, ports: SenderPorts) {
      let n = 0;
      return new AccountingSender({
        workQueue: repos.workQueue,
        dueWork: repos.dueWork,
        transitions: repos.transitions,
        settings: repos.settingReader,
        portsByMode: { [mode]: ports },
        destinations: bound(mode),
        transientErrorPrefixes: [],
        newLeaseToken: () => `lease-${randomUUID()}-${++n}`,
        log,
      });
    }

    function bankRefunder(mode: BooksMode, books: Pick<InMemoryAccounting, "creditNoteRefunds">) {
      return new AccountingDirectBankRefund({
        refunds: repos.directBankRefunds,
        settings: repos.settingReader,
        portsByMode: { [mode]: books.creditNoteRefunds },
        log,
      });
    }

    const ref = (kind: "invoice" | "credit_note", sourceId: string) => {
      const reference = laxReference("bid", kind, sourceId);
      if (!reference.ok) throw new Error(reference.refusal.message);
      return reference.value;
    };

    async function rowOf(reference: string, mode: BooksMode) {
      const [row] = await owner
        .select()
        .from(accountingDocument)
        .where(
          and(
            eq(accountingDocument.laxReference, reference),
            eq(accountingDocument.targetMode, mode),
          ),
        );
      if (!row) throw new Error(`no document ${reference}`);
      return row;
    }

    /** A sent invoice cancelled by a buyer default: its credit note is issued in the books. */
    async function creditedInvoice(books: InMemoryAccounting, mode: BooksMode = "test_org") {
      await aimBooks(mode);
      const buyer = await seedBuyer(owner);
      const raised = await wonAndRaised(owner, buyer, 20_000, 5_000);
      await projection().project(
        await publish(
          "invoice.raised",
          raised.invoice.id,
          {
            invoiceId: raised.invoice.id,
            lotId: raised.payment.lotId,
            buyerLegalEntityId: buyer.buyerEntityId,
            totalPence: 25_000,
            raisedAt: RAISED_AT.toISOString(),
          },
          RAISED_AT,
        ),
      );
      for (let round = 0; round < 6; round++) await sender(mode, books).tick();
      await owner
        .update(bidInvoice)
        .set({ voidedAt: new Date("2031-11-30T10:00:00Z") })
        .where(eq(bidInvoice.id, raised.invoice.id));
      await projection().project(
        await publish("payment.cancelled", raised.payment.id, {
          lotId: raised.payment.lotId,
          buyerUserId: buyer.buyerId,
          reason: "buyer_default",
        }),
      );
      for (let round = 0; round < 6; round++) await sender(mode, books).tick();
      const noteRef = ref("credit_note", `dft-${raised.invoice.id}`);
      const note = await rowOf(noteRef, mode);
      expect(note.state).toBe("issued");
      return { buyer, raised, noteRef, note };
    }
    type Credited = Awaited<ReturnType<typeof creditedInvoice>>;

    /** A direct bank refund of the credit note, moved through its steps as the API does. */
    async function bankRefund(credited: Credited, upTo: "requested" | "approved" | "recorded") {
      const approverId = `books-approver-${randomUUID().slice(0, 8)}`;
      await owner.insert(user).values({
        id: approverId,
        name: "Approver",
        email: `${approverId}@integration.test`,
        emailVerified: true,
        createdAt: RAISED_AT,
        updatedAt: RAISED_AT,
      });
      const [source] = await owner
        .insert(paymentBankSource)
        .values({
          paymentId: credited.raised.payment.id,
          sortCode: "123456",
          // The API seals the number; the worker never reads it, so any envelope will do.
          accountNumberSealed: `v1:sealed-${randomUUID()}`,
          accountLast4: "4321",
          recordedBy: credited.buyer.buyerId,
        })
        .returning();
      const [created] = await owner
        .insert(directBankRefund)
        .values({
          idempotencyKey: `books-${randomUUID()}`,
          paymentId: credited.raised.payment.id,
          bankSourceId: source?.id as string,
          sortCode: "123456",
          accountLast4: "4321",
          creditNoteDocumentId: credited.note.id,
          creditNoteReference: credited.noteRef,
          amountPence: 12_000,
          reason: "The buyer paid after the default",
          requestedBy: credited.buyer.buyerId,
        })
        .returning();
      const id = created?.id as string;
      if (upTo !== "requested") {
        await owner
          .update(directBankRefund)
          .set({ status: "approved", approvedBy: approverId, approvedAt: new Date() })
          .where(eq(directBankRefund.id, id));
      }
      if (upTo === "recorded") {
        await owner
          .update(directBankRefund)
          .set({
            status: "recorded",
            paidOn: "2031-12-02",
            recordedBy: credited.buyer.buyerId,
            recordedAt: new Date(),
          })
          .where(eq(directBankRefund.id, id));
      }
      return id;
    }

    const refundOf = async (id: string) =>
      (await owner.select().from(directBankRefund).where(eq(directBankRefund.id, id)))[0];
    const auditOf = async (id: string, action: "books_refunded" | "books_rejected") =>
      owner
        .select()
        .from(directBankRefundAudit)
        .where(
          and(eq(directBankRefundAudit.refundId, id), eq(directBankRefundAudit.action, action)),
        );

    it("records the refund against the credit note once, from the bank, for the amount paid", async () => {
      const books = new InMemoryAccounting();
      const credited = await creditedInvoice(books);
      const id = await bankRefund(credited, "recorded");

      expect(await bankRefunder("test_org", books).tick()).toEqual({ refunded: 1, refused: 0 });
      expect(books.creditNoteRefundOf("bid", credited.noteRef)).toBe(12_000);
      expect(books.creditNoteRefundAccountOf("bid", credited.noteRef)).toBe("bank");
      expect(await refundOf(id)).toMatchObject({
        booksOutcome: "refunded",
        booksRehearsal: false,
      });
      expect(await auditOf(id, "books_refunded")).toHaveLength(1);

      // Again, and from two workers at once: still one refund, one answer, one audit row.
      await bankRefunder("test_org", books).tick();
      await Promise.all([
        bankRefunder("test_org", books).tick(),
        bankRefunder("test_org", books).tick(),
      ]);
      expect(books.creditNoteRefundOf("bid", credited.noteRef)).toBe(12_000);
      expect(await auditOf(id, "books_refunded")).toHaveLength(1);
    });

    it("sends nothing for a refund that is only requested or approved", async () => {
      const books = new InMemoryAccounting();
      const credited = await creditedInvoice(books);
      const requested = await bankRefund(credited, "requested");
      expect(await bankRefunder("test_org", books).tick()).toEqual({ refunded: 0, refused: 0 });
      expect(books.creditNoteRefundOf("bid", credited.noteRef)).toBeNull();
      expect((await refundOf(requested))?.booksOutcome).toBeNull();
    });

    it("sends two workers racing for one refund once", async () => {
      const books = new InMemoryAccounting();
      const credited = await creditedInvoice(books);
      const id = await bankRefund(credited, "recorded");
      const ticks = await Promise.all([
        bankRefunder("test_org", books).tick(),
        bankRefunder("test_org", books).tick(),
        bankRefunder("test_org", books).tick(),
      ]);
      expect(ticks.reduce((sum, t) => sum + t.refunded, 0)).toBe(1);
      expect(await auditOf(id, "books_refunded")).toHaveLength(1);
    });

    it("holds the credit note for a person when Books refuses the refund", async () => {
      const books = new InMemoryAccounting();
      const credited = await creditedInvoice(books);
      const id = await bankRefund(credited, "recorded");
      // The books already hold another refund of this credit note, so this one is never topped up.
      await books.creditNoteRefunds.refundCreditNote({
        product: "bid",
        entity: "london_auction_xchange",
        creditNoteReference: credited.noteRef,
        contactReference: (credited.note.payload as unknown as { contactReference: string })
          .contactReference,
        amountPence: 100,
        refundedOn: "2031-12-01",
        account: "stripe_clearing",
      } as never);
      const alerts = { raise: vi.fn() };
      const refunder = new AccountingDirectBankRefund({
        refunds: repos.directBankRefunds,
        settings: repos.settingReader,
        portsByMode: { test_org: books.creditNoteRefunds },
        log,
        alerts,
      });

      expect(await refunder.tick()).toEqual({ refunded: 0, refused: 1 });
      expect(await refundOf(id)).toMatchObject({ booksOutcome: "rejected" });
      expect(await auditOf(id, "books_rejected")).toHaveLength(1);
      expect(await rowOf(credited.noteRef, "test_org")).toMatchObject({ state: "needs_review" });
      expect(alerts.raise).toHaveBeenCalledTimes(1);
      expect(books.creditNoteRefundOf("bid", credited.noteRef)).toBe(100);
    });
  },
);
