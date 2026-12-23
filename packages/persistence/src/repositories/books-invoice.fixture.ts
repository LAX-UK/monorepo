import { randomUUID } from "node:crypto";
import type { Database } from "@auction/db";
import {
  accountingDocument,
  accountingDocumentCopy,
  accountingSourceSetting,
  bidInvoice,
} from "@auction/db/schema";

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
  const invoiceId = randomUUID();
  await db.insert(bidInvoice).values({
    id: invoiceId,
    lotId: input.lotId,
    buyerLegalEntityId: input.buyerLegalEntityId,
    sellerLegalEntityId: input.sellerLegalEntityId,
    totalPence: 125_000,
    raisedAt: new Date(),
    dueAt: new Date(Date.now() + 86_400_000),
  });
  const documentId = randomUUID();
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
    state: "issued",
    provider: "books",
    targetProvider: "books",
    targetMode: "live",
    providerId: `fixture-${documentId}`,
    providerNumber: input.number,
  });
  await db.insert(accountingDocumentCopy).values({
    documentId,
    storageKey: `accounting/london_auction_xchange/${documentId}.pdf`,
    byteSize: 1,
    sha256: "0".repeat(64),
    rehearsal: input.rehearsal ?? false,
  });
  await db
    .insert(accountingSourceSetting)
    .values({ product: "bid", xeroMode: "off", booksMode: "live" })
    .onConflictDoUpdate({
      target: accountingSourceSetting.product,
      set: { xeroMode: "off", booksMode: "live" },
    });
  return invoiceId;
}
