import { randomUUID } from "node:crypto";
import type { Database } from "@auction/db";
import {
  accountingDocument,
  accountingDocumentCopy,
  accountingSourceSetting,
  bidInvoice,
} from "@auction/db/schema";

type BooksMode = "off" | "dry_run" | "test_org" | "live";

export type BuyerInvoiceCase = {
  lotId: string;
  buyerLegalEntityId: string;
  sellerLegalEntityId: string;
  /** Bid's Books mode while the invoice is read. */
  booksMode: BooksMode;
  /** Bid's Xero mode while the invoice is read; defaults to off. */
  xeroMode?: "off" | "live";
  /** LAX's own number on the invoice (`bid_invoice.number`), if assigned. */
  laxNumber?: string | null;
  voided?: boolean;
  /** The Books document held for the invoice, if any. */
  document?: {
    state?: "pending" | "issued";
    targetMode?: "dry_run" | "test_org" | "live";
    number?: string | null;
    /** `stored` is LAX's real copy, `rehearsal` a rehearsal's, `none` no copy yet. */
    copy?: "stored" | "rehearsal" | "none";
    /** A Xero-aimed document (never shown to a buyer). */
    provider?: "xero" | "books";
  };
};

/** Integration fixture: one Bid invoice in the given Books state. Returns its id and document id. */
export async function seedBuyerInvoiceCase(
  db: Pick<Database, "insert">,
  input: BuyerInvoiceCase,
): Promise<{ invoiceId: string; documentId: string | null }> {
  const invoiceId = randomUUID();
  await db.insert(bidInvoice).values({
    id: invoiceId,
    lotId: input.lotId,
    buyerLegalEntityId: input.buyerLegalEntityId,
    sellerLegalEntityId: input.sellerLegalEntityId,
    totalPence: 125_000,
    raisedAt: new Date(),
    dueAt: new Date(Date.now() + 86_400_000),
    number: input.laxNumber ?? null,
    voidedAt: input.voided ? new Date() : null,
  });
  await db
    .insert(accountingSourceSetting)
    .values({ product: "bid", xeroMode: input.xeroMode ?? "off", booksMode: input.booksMode })
    .onConflictDoUpdate({
      target: accountingSourceSetting.product,
      set: { xeroMode: input.xeroMode ?? "off", booksMode: input.booksMode },
    });
  const doc = input.document;
  if (!doc) return { invoiceId, documentId: null };
  const documentId = randomUUID();
  const provider = doc.provider ?? "books";
  const issued = (doc.state ?? "issued") === "issued";
  await db.insert(accountingDocument).values({
    id: documentId,
    product: "bid",
    legalEntity: "london_auction_xchange",
    kind: "invoice",
    laxReference: `LAX-BID-INV-${invoiceId.toLowerCase()}`,
    sourceEventRef: `fixture-${documentId}`,
    payload: {},
    netPence: 125_000,
    vatPence: 0,
    grossPence: 125_000,
    state: issued ? "issued" : "pending",
    provider: issued ? provider : null,
    targetProvider: provider,
    targetMode: doc.targetMode ?? "live",
    providerId: issued ? `fixture-${documentId}` : null,
    providerNumber: doc.number === undefined ? "LAX-INV-000123" : doc.number,
  });
  if ((doc.copy ?? "stored") !== "none") {
    await db.insert(accountingDocumentCopy).values({
      documentId,
      storageKey: `accounting/london_auction_xchange/${documentId}.pdf`,
      byteSize: 1,
      sha256: "0".repeat(64),
      rehearsal: doc.copy === "rehearsal",
    });
  }
  return { invoiceId, documentId };
}

/**
 * Integration fixture: a Bid invoice with the invoice Books issued for it live and LAX's stored
 * copy, with Bid aimed at Books live. Returns the invoice id for a payment to point at.
 */
export async function seedIssuedBooksInvoice(
  db: Pick<Database, "insert">,
  input: {
    lotId: string;
    buyerLegalEntityId: string;
    sellerLegalEntityId: string;
    number: string;
    rehearsal?: boolean;
  },
): Promise<string> {
  const { invoiceId } = await seedBuyerInvoiceCase(db, {
    lotId: input.lotId,
    buyerLegalEntityId: input.buyerLegalEntityId,
    sellerLegalEntityId: input.sellerLegalEntityId,
    booksMode: "live",
    document: { number: input.number, copy: input.rehearsal ? "rehearsal" : "stored" },
  });
  return invoiceId;
}
