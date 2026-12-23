import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, lot, payment, user } from "@auction/db/schema";
import { accountSearchTerms } from "@auction/domain";
import { describe, expect, it } from "vitest";
import type { BuyerInvoiceFacts } from "../interfaces/buyer-invoice.reader.js";
import { type BuyerInvoiceCase, seedBuyerInvoiceCase } from "./books-invoice.fixture.js";
import { DrizzleAccountRecordSearchReader } from "./drizzle-account-record-search.reader.js";
import { DrizzleBuyerInvoiceReader } from "./drizzle-buyer-invoice.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

type Row = {
  name: string;
  seed: Omit<BuyerInvoiceCase, "lotId" | "buyerLegalEntityId" | "sellerLegalEntityId">;
  /** What the buyer is shown; `documentId` true means the seeded Books document's id. */
  expected: null | { kind: "books"; number: string } | { kind: "lax"; number: string | null };
};

/**
 * The standing rule (accounting-domain `invoiceStandingOf`) as the buyer's lists read it, one row
 * per branch: issued -> Books' number and copy; Books not live -> LAX's own invoice; preparing,
 * delayed and cancelled -> none. Reads LAX's tables only: a Xero reference never counts.
 */
const ROWS: Row[] = [
  {
    name: "issued live with a stored copy: Books' number and copy",
    seed: { booksMode: "live", document: { number: "LAX-INV-000123" } },
    expected: { kind: "books", number: "LAX-INV-000123" },
  },
  {
    name: "issued live but cancelled (voided): no invoice",
    seed: { booksMode: "live", voided: true, laxNumber: "INV-9", document: {} },
    expected: null,
  },
  {
    name: "issued live but only a rehearsal's copy: not issued to the buyer yet",
    seed: { booksMode: "live", document: { copy: "rehearsal" } },
    expected: null,
  },
  {
    name: "issued live, copy not stored yet: preparing",
    seed: { booksMode: "live", document: { copy: "none" } },
    expected: null,
  },
  {
    name: "live, document not issued: preparing",
    seed: { booksMode: "live", document: { state: "pending", number: null, copy: "none" } },
    expected: null,
  },
  {
    name: "live, no document registered yet: preparing",
    seed: { booksMode: "live", laxNumber: "INV-10" },
    expected: null,
  },
  {
    name: "live, but the document is aimed at the test organisation: not shown",
    seed: { booksMode: "live", document: { targetMode: "test_org" } },
    expected: null,
  },
  {
    name: "test_org: LAX's own invoice, never Books' number",
    seed: {
      booksMode: "test_org",
      laxNumber: "INV-1",
      document: { targetMode: "test_org", number: "TEST-1" },
    },
    expected: { kind: "lax", number: "INV-1" },
  },
  {
    name: "dry_run: LAX's own invoice, never the DRY-RUN number",
    seed: {
      booksMode: "dry_run",
      laxNumber: "INV-2",
      document: { targetMode: "dry_run", number: "DRY-RUN" },
    },
    expected: { kind: "lax", number: "INV-2" },
  },
  {
    name: "Books off: LAX's own invoice",
    seed: { booksMode: "off", laxNumber: "INV-3" },
    expected: { kind: "lax", number: "INV-3" },
  },
  {
    name: "Books off, number not assigned yet: still LAX's invoice",
    seed: { booksMode: "off" },
    expected: { kind: "lax", number: null },
  },
  {
    name: "Books off, invoice voided: no invoice",
    seed: { booksMode: "off", laxNumber: "INV-4", voided: true },
    expected: null,
  },
  {
    name: "Xero live, Books off: LAX's own number, never Xero's",
    seed: {
      booksMode: "off",
      xeroMode: "live",
      laxNumber: "INV-5",
      document: { provider: "xero", targetMode: "live", number: "XERO-INV-0042" },
    },
    expected: { kind: "lax", number: "INV-5" },
  },
  {
    name: "live, document issued by Xero (not Books): not shown",
    seed: { booksMode: "live", document: { provider: "xero" } },
    expected: null,
  },
];

describe.skipIf(!HAS_DB)("buyer invoice reader (integration)", () => {
  it("applies the standing rule to every branch, in one read", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    const now = new Date();
    const tag = randomUUID().slice(0, 8);
    const buyerUserId = `buyer-invoice-${tag}`;
    const buyerId = randomUUID();
    const sellerId = randomUUID();
    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: buyerUserId,
          name: buyerUserId,
          email: `${buyerUserId}@integration.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        });
        const entity = (id: string) => ({
          id,
          displayName: id,
          kind: "individual" as const,
          subkind: "private_collector" as const,
          createdByUserId: buyerUserId,
          status: "approved" as const,
          createdAt: now,
          updatedAt: now,
        });
        await tx.insert(legalEntity).values([entity(buyerId), entity(sellerId)]);
        const reader = new DrizzleBuyerInvoiceReader(tx as never);
        const search = new DrizzleAccountRecordSearchReader(tx as never);

        for (const [index, row] of ROWS.entries()) {
          const lotId = randomUUID();
          await tx.insert(lot).values({
            id: lotId,
            title: `Lot t${tag}r${index}`,
            images: [],
            auctionType: "english",
            startingPrice: "100.00",
            currentPrice: "1000.00",
            minBidIncrement: "10.00",
            startTime: new Date(now.getTime() - 48 * 3_600_000),
            endTime: new Date(now.getTime() - 3_600_000),
            status: "ended",
            sellerLegalEntityId: sellerId,
            winnerId: buyerUserId,
            buyerLegalEntityId: buyerId,
            createdAt: now,
            updatedAt: now,
          });
          const { invoiceId, documentId } = await seedBuyerInvoiceCase(tx, {
            ...row.seed,
            ...(row.seed.laxNumber ? { laxNumber: `${row.seed.laxNumber}-${tag}` } : {}),
            lotId,
            buyerLegalEntityId: buyerId,
            sellerLegalEntityId: sellerId,
          });
          const found = (await reader.readMany([invoiceId, invoiceId])).get(invoiceId) ?? null;
          const expected: BuyerInvoiceFacts | null =
            row.expected === null
              ? null
              : row.expected.kind === "books"
                ? { kind: "books", number: row.expected.number, documentId: documentId ?? "" }
                : {
                    kind: "lax",
                    number: row.expected.number && `${row.expected.number}-${tag}`,
                    documentId: null,
                  };
          expect(found, row.name).toEqual(expected);

          // Workspace invoice search finds exactly what the buyer is shown, LAX's own invoice
          // included while Books is not live, and never a preparing or cancelled one.
          await tx.insert(payment).values({
            id: randomUUID(),
            lotId,
            buyerId: buyerUserId,
            buyerLegalEntityId: buyerId,
            sellerLegalEntityId: sellerId,
            invoiceId,
            amount: "1250.00",
            platformFee: "0.00",
            status: "captured",
            createdAt: now,
          });
          const terms = accountSearchTerms(`t${tag}r${index}`);
          if (!terms) throw new Error("unsearchable");
          const hits = await search.invoices({
            legalEntityId: buyerId,
            userId: buyerUserId,
            scope: "all",
            terms,
            limit: 10,
            offset: 0,
            now,
          });
          expect(
            hits.map((hit) => hit.invoiceNumber),
            row.name,
          ).toEqual(expected ? [expected.number ?? ""] : []);
        }

        // Nothing asked, nothing read; an unknown invoice has nothing to show.
        expect((await reader.readMany([])).size).toBe(0);
        expect((await reader.readMany([randomUUID()])).size).toBe(0);
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    }
  });
});
