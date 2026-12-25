import {
  type AccountingDocument,
  type Invoice,
  type IssueOutcome,
  type LineInput,
  type Product,
  type RemainderApplication,
  type Result,
  buildBill,
  buildBillPayment,
  buildContact,
  buildCreditNoteFor,
  buildInclusiveInvoice,
  buildInvoice,
  buildPayment,
  compareWithProviderTotals,
  expectedTotals,
  isLockedPeriodReason,
  legalEntityFor,
  planBankCreditNoteRefund,
  planCreditNoteRefund,
  vendorContactSourceId,
} from "@auction/accounting-domain";
import type { AccountingPorts } from "../adapter/index.js";
import { ZOHO_BOOKS_REJECTIONS as R } from "../adapter/rejections.js";
import { isTransientRejection } from "../outcome.js";
import type { TestApi } from "./contract.js";
import type { FaultInjector } from "./faults.js";
import { BID_ORG_ID, SHOP_ORG_ID } from "./org-fixtures.js";

/** What the contract needs from an implementation of the accounting ports. */
export interface AccountingSubject {
  readonly ports: AccountingPorts;
  readonly faults: FaultInjector;
  /** Waits for a call to finish (an adapter that backs off needs its clock run forward). */
  settle<T>(call: Promise<T>): Promise<T>;
}

/** Variations of the subject some cases need. */
export interface SubjectOptions {
  /** No Bid organisation, as until it exists. */
  readonly withoutBid?: boolean;
}

function must<T>(result: Result<T, string>): T {
  if (!result.ok) throw new Error(`fixture refused: ${result.refusal.code}`);
  return result.value;
}

/*
 * London Art Exchange (Shop, lax.art) is not VAT registered, so its documents carry no VAT. The
 * VAT cases run against the Bid organisation, which the fixtures model as registered only so that
 * the VAT paths have somewhere to run (the real answer is an open owner/accountant question).
 */
const GOODS: LineInput = {
  description: "Print, edition 1/50",
  quantity: 1,
  unitNetPence: 10_000,
  treatment: "standard",
  role: "goods",
};
const DELIVERY: LineInput = {
  description: "Delivery",
  quantity: 1,
  unitNetPence: 1_500,
  treatment: "standard",
  role: "delivery",
};
const MARGIN: LineInput = {
  description: "Original work",
  quantity: 1,
  unitNetPence: 250_000,
  treatment: "margin_scheme",
  role: "goods",
};
const ZERO: LineInput = {
  description: "Book",
  quantity: 2,
  unitNetPence: 1_999,
  treatment: "zero",
  role: "goods",
};
const NO_VAT_GOODS: LineInput = {
  description: "Print, edition 1/50",
  quantity: 1,
  unitNetPence: 10_000,
  treatment: "outside_scope",
  role: "goods",
};
const NO_VAT_DELIVERY: LineInput = {
  description: "Delivery",
  quantity: 1,
  unitNetPence: 1_500,
  treatment: "outside_scope",
  role: "delivery",
};

const SHOP: Product = "shop";
const BID: Product = "bid";

function contact(product: Product, sourceId = "buyer-1", name = "Test Buyer") {
  return must(buildContact({ product, sourceId, name, email: "buyer@example.test" }));
}

function invoice(product: Product, sourceId: string, lines: LineInput[], contactId = "buyer-1") {
  return must(
    buildInvoice({
      product,
      sourceId,
      contactReference: contact(product, contactId).reference,
      issuedOn: "2026-11-12",
      dueOn: "2026-11-26",
      lines,
    }),
  );
}

function bill(product: Product, sourceId: string, lines: LineInput[], contactId = "seller-1") {
  return must(
    buildBill({
      product,
      sourceId,
      contactReference: contact(product, contactId).reference,
      issuedOn: "2026-11-12",
      dueOn: "2026-11-19",
      lines,
    }),
  );
}

function issuedOf(outcome: IssueOutcome) {
  if (outcome.status !== "issued") {
    const why = "reason" in outcome ? outcome.reason : "detail" in outcome ? outcome.detail : "";
    throw new Error(`expected issued, got ${outcome.status} ${why ?? ""}`);
  }
  return outcome;
}

/**
 * One suite, run against every implementation of the accounting ports: the in-memory fake and the
 * Books adapter. If both pass, code written against the fake behaves the same against Books.
 */
export function runAccountingContract(
  api: TestApi,
  makeSubject: (options?: SubjectOptions) => AccountingSubject | Promise<AccountingSubject>,
): void {
  const { describe, it, expect } = api;

  /** A subject that already holds the buyer's contact for the product. */
  async function withContact(product: Product = SHOP) {
    const s = await makeSubject();
    issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(product))));
    return s;
  }

  /** Nothing is held for the document (looked for as its own product's entity would hold it). */
  async function notIssued(s: AccountingSubject, document: AccountingDocument) {
    const asFiled = { ...document, entity: legalEntityFor(document.product) } as AccountingDocument;
    const found = await s.settle(s.ports.lookup.findDocument(asFiled));
    expect(found.status).toBe("not_found");
  }

  describe("accounting ports contract", () => {
    describe("contacts", () => {
      it("creates a contact once and returns the same identity for the same reference", async () => {
        const s = await makeSubject();
        const first = issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP))));
        const again = issuedOf(
          await s.settle(s.ports.contacts.upsertContact(contact(SHOP, "buyer-1", "Renamed Buyer"))),
        );
        expect(again.providerId).toBe(first.providerId);
        expect(first.totals).toEqual({ netPence: 0, vatPence: 0, grossPence: 0 });
      });

      it("keeps two contacts apart", async () => {
        const s = await makeSubject();
        const a = issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP, "a"))));
        const b = issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP, "b"))));
        expect(a.providerId === b.providerId).toBe(false);
      });

      it("keeps a person's customer and vendor contacts apart, each created once", async () => {
        const s = await makeSubject();
        const person = contact(SHOP, "both");
        const customer = issuedOf(await s.settle(s.ports.contacts.upsertContact(person)));
        const vendor = issuedOf(await s.settle(s.ports.vendors.upsertVendor(person)));
        const vendorAgain = issuedOf(await s.settle(s.ports.vendors.upsertVendor(person)));
        expect(vendor.providerId === customer.providerId).toBe(false);
        expect(vendorAgain.providerId).toBe(vendor.providerId);
      });
    });

    describe("invoices", () => {
      it("issues a VAT invoice whose totals equal ours exactly", async () => {
        const s = await withContact(BID);
        const doc = invoice(BID, "inv-1", [GOODS, DELIVERY]);
        const out = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        expect(compareWithProviderTotals(doc.totals, out.totals)).toEqual({ matches: true });
        expect(out.number === "").toBe(false);
      });

      it("handles zero rated, margin scheme and multi-quantity lines", async () => {
        const s = await withContact(BID);
        const doc = invoice(BID, "inv-mixed", [MARGIN, ZERO, GOODS]);
        const out = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        expect(out.totals).toEqual(doc.totals);
      });

      it("issues an invoice with no VAT for the organisation that is not VAT registered", async () => {
        const s = await withContact(SHOP);
        const doc = invoice(SHOP, "inv-novat", [NO_VAT_GOODS, NO_VAT_DELIVERY]);
        const out = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        expect(out.totals).toEqual(doc.totals);
        expect(out.totals.vatPence).toBe(0);
      });

      it("never makes a second invoice for the same reference", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-dup", [NO_VAT_GOODS]);
        const first = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        const again = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        expect(again.providerId).toBe(first.providerId);
        expect(again.number).toBe(first.number);
      });

      it("refuses an invoice for a contact that does not exist", async () => {
        const s = await makeSubject();
        const out = await s.settle(
          s.ports.invoices.issueInvoice(invoice(SHOP, "inv-orphan", [NO_VAT_GOODS])),
        );
        expect(out).toEqual({ status: "rejected", reason: "zoho_books_contact_missing" });
      });

      it("refuses an invoice to a person held only as a vendor", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.vendors.upsertVendor(contact(SHOP))));
        const doc = invoice(SHOP, "inv-vendor", [NO_VAT_GOODS]);
        const out = await s.settle(s.ports.invoices.issueInvoice(doc));
        expect(out).toEqual({ status: "rejected", reason: "zoho_books_contact_missing" });
        await notIssued(s, doc);
      });

      it("finds an issued invoice by reference with the same identity and totals", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-find", [NO_VAT_GOODS]);
        const out = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        const found = await s.settle(s.ports.lookup.findDocument(doc));
        expect(found.status).toBe("found");
        if (found.status !== "found") return;
        expect(found.providerId).toBe(out.providerId);
        expect(found.number).toBe(out.number);
        expect(found.totals).toEqual(out.totals);
      });

      it("reports not_found for a reference nothing was issued for", async () => {
        const s = await withContact();
        await notIssued(s, invoice(SHOP, "inv-never", [NO_VAT_GOODS]));
      });

      it("is unavailable for a reference of another kind or product", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-kind", [NO_VAT_GOODS]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        const wrongKind = await s.settle(
          s.ports.lookup.findDocument({
            ...doc,
            reference: doc.reference.replace("-INV-", "-BILL-"),
          }),
        );
        expect(wrongKind.status).toBe("unavailable");
        const wrongProduct = await s.settle(
          s.ports.lookup.findDocument({
            ...doc,
            reference: doc.reference.replace("-SHOP-", "-ART-"),
          }),
        );
        expect(wrongProduct.status).toBe("unavailable");
      });

      it("keeps the two legal entities' books apart", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(BID))));
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP))));
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(invoice(BID, "same-id", [GOODS]))));
        await notIssued(s, invoice(SHOP, "same-id", [GOODS]));
      });
    });

    describe("one organisation per document", () => {
      it("refuses a Bid invoice that claims the London Art Exchange entity, in neither organisation", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(BID))));
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP))));
        const doc: Invoice = {
          ...invoice(BID, "cross-1", [GOODS]),
          entity: "london_art_exchange",
        };
        expect(await s.settle(s.ports.invoices.issueInvoice(doc))).toEqual({
          status: "rejected",
          reason: R.entityMismatch,
        });
        await notIssued(s, doc);
      });

      it("refuses a Shop invoice that claims the Bid entity", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(BID))));
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP))));
        const doc: Invoice = {
          ...invoice(SHOP, "cross-2", [NO_VAT_GOODS]),
          entity: "london_auction_xchange",
        };
        expect(await s.settle(s.ports.invoices.issueInvoice(doc))).toEqual({
          status: "rejected",
          reason: R.entityMismatch,
        });
        await notIssued(s, doc);
      });

      it("refuses a Bid invoice whose contact is a Shop contact, even when both exist", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(BID))));
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP))));
        const doc: Invoice = {
          ...invoice(BID, "cross-3", [GOODS]),
          contactReference: contact(SHOP).reference,
        };
        expect(await s.settle(s.ports.invoices.issueInvoice(doc))).toEqual({
          status: "rejected",
          reason: R.entityMismatch,
        });
        await notIssued(s, doc);
      });

      it("refuses a document for the Bid entity while its organisation is not configured", async () => {
        const s = await makeSubject({ withoutBid: true });
        expect(await s.settle(s.ports.contacts.upsertContact(contact(BID)))).toEqual({
          status: "rejected",
          reason: R.organisationNotConfigured,
        });
        const found = await s.settle(s.ports.lookup.findDocument(contact(BID)));
        expect(found.status).toBe("unavailable");
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP))));
      });
    });

    describe("destination", () => {
      it("names the organisation each product's documents go to, the one chosen for the document", async () => {
        const s = await makeSubject();
        const { destination } = s.ports;
        expect(destination.destinationFor(BID)).toEqual({
          kind: "organisation",
          organisationId: BID_ORG_ID,
        });
        expect(destination.destinationFor(SHOP)).toEqual({
          kind: "organisation",
          organisationId: SHOP_ORG_ID,
        });
        expect(destination.destinationFor("lax_art")).toEqual({
          kind: "organisation",
          organisationId: SHOP_ORG_ID,
        });
      });

      it("cannot name one for a product whose organisation is not configured", async () => {
        const s = await makeSubject({ withoutBid: true });
        expect(s.ports.destination.destinationFor(BID)).toEqual({
          kind: "unconfigured",
          reason: R.organisationNotConfigured,
        });
      });
    });

    describe("Shop invoices LAX numbered", () => {
      const shopInvoice = (orderId: string, number: string) =>
        must(
          buildInclusiveInvoice({
            product: SHOP,
            sourceId: orderId,
            contactReference: contact(SHOP).reference,
            issuedOn: "2026-11-12",
            dueOn: "2026-11-12",
            number,
            lines: [
              {
                description: "Print, edition 1/50",
                grossPence: 45_000,
                vatPence: 0,
                treatment: "outside_scope",
                role: "goods",
              },
              {
                description: "Framing: Natural oak",
                grossPence: 12_000,
                vatPence: 0,
                treatment: "outside_scope",
                role: "goods",
              },
              {
                description: "UK insured delivery",
                grossPence: 2_500,
                vatPence: 0,
                treatment: "outside_scope",
                role: "delivery",
              },
            ],
          }),
        );

      it("keeps the Shop's own number, so Books continues the LAX-INV- series", async () => {
        const s = await withContact(SHOP);
        const issued = issuedOf(
          await s.settle(s.ports.invoices.issueInvoice(shopInvoice("order-1", "LAX-INV-000124"))),
        );
        expect(issued.number).toBe("LAX-INV-000124");
        expect(issued.totals).toEqual({ netPence: 59_500, vatPence: 0, grossPence: 59_500 });
      });

      it("refuses a number Books already holds rather than renumbering it", async () => {
        const s = await withContact(SHOP);
        issuedOf(
          await s.settle(s.ports.invoices.issueInvoice(shopInvoice("order-1", "LAX-INV-000124"))),
        );
        const again = await s.settle(
          s.ports.invoices.issueInvoice(shopInvoice("order-2", "LAX-INV-000124")),
        );
        expect(again.status).toBe("rejected");
        await notIssued(s, shopInvoice("order-2", "LAX-INV-000124"));
      });

      it("holds for a person an invoice Books renumbered, on the send and on lookup", async () => {
        const s = await withContact(SHOP);
        const doc = shopInvoice("order-3", "LAX-INV-000125");
        s.faults.inject("renumbered");
        const out = await s.settle(s.ports.invoices.issueInvoice(doc));
        expect(out.status).toBe("differs");
        if (out.status !== "differs") throw new Error("expected differs");
        expect(out.reason).toBe("zoho_books_number_differs");
        expect(out.number === "LAX-INV-000125").toBe(false);
        // Looked up again (a lost answer, a retry), it is the same document, still held.
        const found = await s.settle(s.ports.lookup.findDocument(doc));
        expect(found.status).toBe("differs");
        if (found.status !== "differs") throw new Error("expected differs");
        expect(found.reason).toBe("zoho_books_number_differs");
        expect(found.providerId).toBe(out.providerId);
        // A resend is never a second invoice: the same one, still held.
        const again = await s.settle(s.ports.invoices.issueInvoice(doc));
        expect(again.status).toBe("differs");
        if (again.status !== "differs") throw new Error("expected differs");
        expect(again.providerId).toBe(out.providerId);
      });
    });

    describe("VAT registration", () => {
      it("refuses a VAT line for the organisation that is not VAT registered, and creates nothing", async () => {
        const s = await withContact(SHOP);
        const doc = invoice(SHOP, "inv-vat-lae", [GOODS]);
        expect(await s.settle(s.ports.invoices.issueInvoice(doc))).toEqual({
          status: "rejected",
          reason: R.vatOnUnregisteredEntity,
        });
        await notIssued(s, doc);
      });

      it("refuses a standard-rated line with no VAT in it for that organisation too", async () => {
        const s = await withContact(SHOP);
        const doc = invoice(SHOP, "inv-vat-1p", [{ ...GOODS, unitNetPence: 2 }]);
        expect(doc.totals.vatPence).toBe(0);
        expect(await s.settle(s.ports.invoices.issueInvoice(doc))).toEqual({
          status: "rejected",
          reason: R.vatOnUnregisteredEntity,
        });
      });

      it("refuses a VAT bill for that organisation", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.vendors.upsertVendor(contact(SHOP, "seller-1"))));
        const doc = bill(SHOP, "bill-vat-lae", [GOODS]);
        expect(await s.settle(s.ports.bills.issueBill(doc))).toEqual({
          status: "rejected",
          reason: R.vatOnUnregisteredEntity,
        });
        await notIssued(s, doc);
      });
    });

    describe("a payment's remainder applied to an invoice issued after it", () => {
      /** A payment of £150 applied to invoice A only; invoice B (£115) comes later. */
      async function paidWithRest() {
        const s = await withContact();
        const a = invoice(SHOP, "rest-a", [NO_VAT_GOODS]);
        const b = invoice(SHOP, "rest-b", [NO_VAT_GOODS, NO_VAT_DELIVERY]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(a)));
        const payment = must(
          buildPayment({
            product: SHOP,
            sourceId: "rest-pay",
            contactReference: a.contactReference,
            receivedOn: "2026-11-12",
            amountPence: a.totals.grossPence + b.totals.grossPence,
            allocations: [{ invoiceReference: a.reference, amountPence: a.totals.grossPence }],
          }),
        );
        issuedOf(await s.settle(s.ports.payments.recordPayment(payment)));
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(b)));
        const application: RemainderApplication = {
          product: SHOP,
          entity: legalEntityFor(SHOP),
          paymentReference: payment.reference,
          invoiceReference: b.reference,
          contactReference: a.contactReference,
          amountPence: b.totals.grossPence,
        };
        return { s, a, b, payment, application };
      }

      it("applies it once; a second run is already applied, nothing sent again", async () => {
        const { s, application } = await paidWithRest();
        expect(await s.settle(s.ports.remainders.applyRemainder(application))).toEqual({
          status: "applied",
          rehearsal: false,
        });
        expect(await s.settle(s.ports.remainders.applyRemainder(application))).toEqual({
          status: "already_applied",
          rehearsal: false,
        });
      });

      it("refuses more than the payment left unapplied", async () => {
        const { s, application } = await paidWithRest();
        const out = await s.settle(
          s.ports.remainders.applyRemainder({
            ...application,
            amountPence: application.amountPence + 1,
          }),
        );
        expect(out).toEqual({ status: "rejected", reason: R.remainderUnavailable });
      });

      it("refuses an invoice not in the books, and a reference of another product", async () => {
        const { s, application } = await paidWithRest();
        const missing = await s.settle(
          s.ports.remainders.applyRemainder({
            ...application,
            invoiceReference: invoice(SHOP, "rest-never", [NO_VAT_GOODS]).reference,
          }),
        );
        expect(missing).toEqual({ status: "rejected", reason: "zoho_books_invoice_missing" });
        const foreign = await s.settle(
          s.ports.remainders.applyRemainder({
            ...application,
            invoiceReference: invoice(BID, "rest-b", [GOODS]).reference,
          }),
        );
        expect(foreign).toEqual({ status: "rejected", reason: R.entityMismatch });
      });
    });

    describe("payments", () => {
      async function twoInvoices() {
        const s = await withContact();
        const a = invoice(SHOP, "pay-a", [NO_VAT_GOODS]);
        const b = invoice(SHOP, "pay-b", [NO_VAT_GOODS, NO_VAT_DELIVERY]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(a)));
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(b)));
        return { s, a, b };
      }
      const pay = (sourceId: string, a: Invoice, b: Invoice, amountPence = 40_000) =>
        must(
          buildPayment({
            product: SHOP,
            sourceId,
            contactReference: a.contactReference,
            receivedOn: "2026-11-12",
            amountPence,
            allocations: [
              { invoiceReference: a.reference, amountPence: a.totals.grossPence },
              { invoiceReference: b.reference, amountPence: b.totals.grossPence },
            ],
          }),
        );

      it("records a payment across several invoices, the rest left unallocated", async () => {
        const { s, a, b } = await twoInvoices();
        const payment = pay("pay-1", a, b);
        const out = issuedOf(await s.settle(s.ports.payments.recordPayment(payment)));
        expect(out.totals).toEqual(expectedTotals(payment));
        const again = issuedOf(await s.settle(s.ports.payments.recordPayment(payment)));
        expect(again.providerId).toBe(out.providerId);
      });

      it("records one payment applied exactly across every invoice it settles (Pay several)", async () => {
        const { s, a, b } = await twoInvoices();
        const exact = a.totals.grossPence + b.totals.grossPence;
        const payment = pay("pay-several", a, b, exact);
        expect(payment.kind === "payment" && payment.unallocatedPence).toBe(0);
        const out = issuedOf(await s.settle(s.ports.payments.recordPayment(payment)));
        expect(out.totals).toEqual(expectedTotals(payment));
        expect(out.totals.grossPence).toBe(exact);
      });

      it("refuses a payment whose invoice is not in the books yet, posting nothing; then records it once", async () => {
        const s = await withContact();
        const a = invoice(SHOP, "pay-early-a", [NO_VAT_GOODS]);
        const b = invoice(SHOP, "pay-early-b", [NO_VAT_GOODS]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(a)));
        const payment = pay("pay-early", a, b, a.totals.grossPence + b.totals.grossPence);
        const early = await s.settle(s.ports.payments.recordPayment(payment));
        expect(early).toEqual({ status: "rejected", reason: "zoho_books_invoice_missing" });
        expect(await s.settle(s.ports.lookup.findDocument(payment))).toEqual({
          status: "not_found",
        });
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(b)));
        const made = issuedOf(await s.settle(s.ports.payments.recordPayment(payment)));
        const again = issuedOf(await s.settle(s.ports.payments.recordPayment(payment)));
        expect(again.providerId).toBe(made.providerId);
      });

      it("holds for a person a payment held under our reference with other allocations", async () => {
        const { s, a, b } = await twoInvoices();
        const first = issuedOf(await s.settle(s.ports.payments.recordPayment(pay("pay-2", a, b))));
        const changed = {
          ...pay("pay-2", a, b),
          allocations: [{ invoiceReference: a.reference, amountPence: a.totals.grossPence }],
        };
        const held = await s.settle(s.ports.payments.recordPayment(changed));
        // Books holds a payment under our reference that is not ours: kept with its identity for a
        // person, never a refusal that could be retried.
        expect(held).toEqual({
          status: "differs",
          reason: R.paymentMismatch,
          number: first.number,
          providerId: first.providerId,
          pdfRef: first.pdfRef,
          totals: first.totals,
        });
      });

      it("a payment Books makes but reads back different is held with its identity, and never made twice", async () => {
        const { s, a, b } = await twoInvoices();
        const payment = pay("pay-read-back", a, b);
        s.faults.inject("read_back_differs");
        const made = await s.settle(s.ports.payments.recordPayment(payment));
        // It exists in Books: never a refusal (which could be retried as a new create).
        if (made.status !== "differs") throw new Error(`expected differs, got ${made.status}`);
        expect(made.reason).toBe(R.paymentMismatch);
        expect(made.totals).toEqual(expectedTotals(payment));
        // Sent again it is the same payment, held again: never a second one.
        const again = await s.settle(s.ports.payments.recordPayment(payment));
        expect(again).toEqual(made);
        // A lookup reads it back with the same check: differs, with the same identity, never found.
        expect(await s.settle(s.ports.lookup.findDocument(payment))).toEqual(made);
      });

      it("a payment held under our reference with other allocations is differs on lookup, not found", async () => {
        const { s, a, b } = await twoInvoices();
        const first = issuedOf(await s.settle(s.ports.payments.recordPayment(pay("pay-3", a, b))));
        const ours = {
          ...pay("pay-3", a, b),
          allocations: [{ invoiceReference: a.reference, amountPence: a.totals.grossPence }],
        };
        // As after a lost answer: only the lookup can tell, and it must read the payment back.
        expect(await s.settle(s.ports.lookup.findDocument(ours))).toEqual({
          status: "differs",
          reason: R.paymentMismatch,
          number: first.number,
          providerId: first.providerId,
          pdfRef: first.pdfRef,
          totals: first.totals,
        });
        expect((await s.settle(s.ports.lookup.findDocument(pay("pay-3", a, b)))).status).toBe(
          "found",
        );
      });

      it("a lost answer on a payment is unknown, it can be found, and a resend is the same payment", async () => {
        const { s, a, b } = await twoInvoices();
        const payment = pay("pay-lost", a, b);
        s.faults.inject("timeout_after_commit");
        expect((await s.settle(s.ports.payments.recordPayment(payment))).status).toBe("unknown");
        const found = await s.settle(s.ports.lookup.findDocument(payment));
        expect(found.status).toBe("found");
        const resent = issuedOf(await s.settle(s.ports.payments.recordPayment(payment)));
        if (found.status === "found") expect(resent.providerId).toBe(found.providerId);
      });

      it("refuses a payment against an invoice that does not exist", async () => {
        const s = await withContact();
        const ghost = invoice(SHOP, "ghost", [NO_VAT_GOODS]);
        const payment = must(
          buildPayment({
            product: SHOP,
            sourceId: "pay-ghost",
            contactReference: ghost.contactReference,
            receivedOn: "2026-11-12",
            amountPence: 1_000,
            allocations: [{ invoiceReference: ghost.reference, amountPence: 1_000 }],
          }),
        );
        expect(await s.settle(s.ports.payments.recordPayment(payment))).toEqual({
          status: "rejected",
          reason: "zoho_books_invoice_missing",
        });
      });
    });

    describe("credit notes", () => {
      function credited(source: Invoice, sourceId = "cn-1") {
        return must(
          buildCreditNoteFor(source, {
            sourceId,
            issuedOn: "2026-11-13",
            buckets: {
              paidGoodsPence: 12_000,
              paidDeliveryPence: 1_800,
              refundedGoodsPence: 0,
              refundedDeliveryPence: 0,
            },
            request: { goodsPence: 6_000, deliveryPence: 0 },
            priorCredits: [],
          }),
        );
      }

      it("issues a partial VAT credit note on an issued invoice with matching totals", async () => {
        const s = await withContact(BID);
        const inv = invoice(BID, "cn-inv", [GOODS, DELIVERY]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(inv)));
        const note = credited(inv);
        const out = issuedOf(await s.settle(s.ports.creditNotes.issueCreditNote(note)));
        expect(compareWithProviderTotals(note.totals, out.totals)).toEqual({ matches: true });
      });

      it("refuses, and sends nothing for, a credit whose VAT Books would work out a penny differently", async () => {
        const s = await withContact(BID);
        // 8p + 2p VAT. Crediting 8p carries 1p VAT (what Books works out for 8p), so the 2p rest
        // must carry the last 1p; Books takes 0p VAT on any line of 2p or less, so no allocation
        // of it into lines can match Books.
        const inv = invoice(BID, "cn-penny", [{ ...GOODS, unitNetPence: 8 }]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(inv)));
        const buckets = {
          paidGoodsPence: 10,
          paidDeliveryPence: 0,
          refundedGoodsPence: 0,
          refundedDeliveryPence: 0,
        };
        const first = must(
          buildCreditNoteFor(inv, {
            sourceId: "cn-penny-1",
            issuedOn: "2026-11-13",
            buckets,
            request: { goodsPence: 8, deliveryPence: 0 },
            priorCredits: [],
          }),
        );
        const note = must(
          buildCreditNoteFor(inv, {
            sourceId: "cn-penny",
            issuedOn: "2026-11-13",
            buckets: { ...buckets, refundedGoodsPence: 8 },
            request: { goodsPence: 2, deliveryPence: 0 },
            priorCredits: [first],
          }),
        );
        expect(note.totals).toEqual({ netPence: 1, vatPence: 1, grossPence: 2 });
        expect(await s.settle(s.ports.creditNotes.issueCreditNote(note))).toEqual({
          status: "rejected",
          reason: R.vatDiffersFromBooks,
        });
        await notIssued(s, note);
      });

      it("issues a partial credit whose VAT the domain works out as Books does (3p of 25p: 1p)", async () => {
        const s = await withContact(BID);
        const inv = invoice(BID, "cn-third", [{ ...GOODS, unitNetPence: 21 }]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(inv)));
        const note = must(
          buildCreditNoteFor(inv, {
            sourceId: "cn-third",
            issuedOn: "2026-11-13",
            buckets: {
              paidGoodsPence: 25,
              paidDeliveryPence: 0,
              refundedGoodsPence: 0,
              refundedDeliveryPence: 0,
            },
            request: { goodsPence: 3, deliveryPence: 0 },
            priorCredits: [],
          }),
        );
        expect(note.totals).toEqual({ netPence: 2, vatPence: 1, grossPence: 3 });
        const out = issuedOf(await s.settle(s.ports.creditNotes.issueCreditNote(note)));
        expect(compareWithProviderTotals(note.totals, out.totals)).toEqual({ matches: true });
      });

      it("a credit note a penny off on read-back is reported as it is, never adjusted", async () => {
        const s = await withContact(BID);
        const inv = invoice(BID, "cn-drift", [GOODS, DELIVERY]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(inv)));
        const note = credited(inv, "cn-drift");
        s.faults.inject("totals_drift");
        const out = issuedOf(await s.settle(s.ports.creditNotes.issueCreditNote(note)));
        expect(compareWithProviderTotals(note.totals, out.totals).matches).toBe(false);
      });

      it("a lost answer on a credit note is unknown, and a resend is the same credit note", async () => {
        const s = await withContact(BID);
        const inv = invoice(BID, "cn-lost", [GOODS, DELIVERY]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(inv)));
        const note = credited(inv, "cn-lost");
        s.faults.inject("timeout_after_commit");
        expect((await s.settle(s.ports.creditNotes.issueCreditNote(note))).status).toBe("unknown");
        const found = await s.settle(s.ports.lookup.findDocument(note));
        expect(found.status).toBe("found");
        const resent = issuedOf(await s.settle(s.ports.creditNotes.issueCreditNote(note)));
        if (found.status === "found") expect(resent.providerId).toBe(found.providerId);
      });

      it("a refused credit note leaves nothing in Books (never a part of one)", async () => {
        const s = await withContact(BID);
        const inv = invoice(BID, "cn-limited", [GOODS, DELIVERY]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(inv)));
        const note = credited(inv, "cn-limited");
        s.faults.inject("rate_limited");
        expect((await s.settle(s.ports.creditNotes.issueCreditNote(note))).status).toBe("rejected");
        await notIssued(s, note);
      });

      it("refuses a credit note for an invoice that was never issued", async () => {
        const s = await withContact(BID);
        const note = credited(invoice(BID, "cn-missing", [GOODS, DELIVERY]));
        expect(await s.settle(s.ports.creditNotes.issueCreditNote(note))).toEqual({
          status: "rejected",
          reason: "zoho_books_invoice_missing",
        });
      });
    });

    describe("a refund's credit note refunded from Stripe clearing", () => {
      async function issuedRefund(sourceId: string) {
        const s = await withContact(BID);
        const inv = invoice(BID, `${sourceId}-inv`, [GOODS, DELIVERY]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(inv)));
        const note = must(
          buildCreditNoteFor(inv, {
            sourceId,
            issuedOn: "2026-11-13",
            buckets: {
              paidGoodsPence: 12_000,
              paidDeliveryPence: 1_800,
              refundedGoodsPence: 0,
              refundedDeliveryPence: 0,
            },
            request: { goodsPence: 6_000, deliveryPence: 0 },
            priorCredits: [],
            refund: { account: "stripe_clearing", refundedOn: "2026-11-13" },
          }),
        );
        issuedOf(await s.settle(s.ports.creditNotes.issueCreditNote(note)));
        const refund = must(planCreditNoteRefund(note));
        return { s, inv, note, refund };
      }

      it("refunds its whole gross once; a second run is already refunded, nothing sent again", async () => {
        const { s, refund } = await issuedRefund("cnr-once");
        expect(refund.amountPence).toBe(6_000);
        expect(await s.settle(s.ports.creditNoteRefunds.refundCreditNote(refund))).toEqual({
          status: "refunded",
          rehearsal: false,
        });
        expect(await s.settle(s.ports.creditNoteRefunds.refundCreditNote(refund))).toEqual({
          status: "already_refunded",
          rehearsal: false,
        });
      });

      it("never tops up a credit note already refunded for another amount", async () => {
        const { s, refund } = await issuedRefund("cnr-other");
        await s.settle(s.ports.creditNoteRefunds.refundCreditNote({ ...refund, amountPence: 100 }));
        expect(await s.settle(s.ports.creditNoteRefunds.refundCreditNote(refund))).toEqual({
          status: "rejected",
          reason: R.creditNoteRefundDiffers,
        });
      });

      describe("a direct bank refund", () => {
        async function bankRefund(sourceId: string, amountPence: number) {
          const issued = await issuedRefund(sourceId);
          const plan = must(
            planBankCreditNoteRefund({
              creditNote: issued.note,
              amountPence,
              paidOn: "2026-11-20",
            }),
          );
          return { ...issued, plan };
        }

        it("refunds part of the credit note from the bank once; a second run sends nothing", async () => {
          const { s, plan } = await bankRefund("cnr-bank", 2_500);
          expect(plan.account).toBe("bank");
          expect(await s.settle(s.ports.creditNoteRefunds.refundCreditNote(plan))).toEqual({
            status: "refunded",
            rehearsal: false,
          });
          expect(await s.settle(s.ports.creditNoteRefunds.refundCreditNote(plan))).toEqual({
            status: "already_refunded",
            rehearsal: false,
          });
        });

        it("never tops up a credit note that has a refund of another amount or from another account", async () => {
          const { s, plan, refund } = await bankRefund("cnr-bank-other", 2_500);
          await s.settle(s.ports.creditNoteRefunds.refundCreditNote(plan));
          expect(
            await s.settle(
              s.ports.creditNoteRefunds.refundCreditNote({ ...plan, amountPence: 3_000 }),
            ),
          ).toEqual({ status: "rejected", reason: R.creditNoteRefundDiffers });
          expect(await s.settle(s.ports.creditNoteRefunds.refundCreditNote(refund))).toEqual({
            status: "rejected",
            reason: R.creditNoteRefundDiffers,
          });
        });
      });

      it("refuses a credit note not in the books, and a reference of another product", async () => {
        const { s, refund } = await issuedRefund("cnr-missing");
        expect(
          await s.settle(
            s.ports.creditNoteRefunds.refundCreditNote({
              ...refund,
              creditNoteReference: "LAX-BID-CN-never-sent",
            }),
          ),
        ).toEqual({ status: "rejected", reason: "zoho_books_credit_note_missing" });
        expect(
          await s.settle(
            s.ports.creditNoteRefunds.refundCreditNote({
              ...refund,
              creditNoteReference: "LAX-SHOP-CN-cnr-missing",
            }),
          ),
        ).toEqual({ status: "rejected", reason: R.entityMismatch });
      });

      it("refuses a refund from anything but Stripe clearing, or of nothing", async () => {
        const { s, refund } = await issuedRefund("cnr-account");
        expect(
          await s.settle(s.ports.creditNoteRefunds.refundCreditNote({ ...refund, amountPence: 0 })),
        ).toEqual({ status: "rejected", reason: R.creditNoteRefundDiffers });
      });
    });

    describe("bills", () => {
      it("issues a VAT bill to a vendor", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.vendors.upsertVendor(contact(BID, "seller-1"))));
        const doc = bill(BID, "bill-1", [{ ...GOODS, description: "Seller payout" }]);
        const out = issuedOf(await s.settle(s.ports.bills.issueBill(doc)));
        expect(out.totals).toEqual(doc.totals);
      });

      it("issues a bill with no VAT to a vendor of the organisation that is not VAT registered", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.vendors.upsertVendor(contact(SHOP, "seller-1"))));
        const doc = bill(SHOP, "bill-novat", [{ ...NO_VAT_GOODS, description: "Artist payout" }]);
        const out = issuedOf(await s.settle(s.ports.bills.issueBill(doc)));
        expect(out.totals).toEqual(doc.totals);
      });

      it("refuses a bill to a person held only as a customer", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.contacts.upsertContact(contact(SHOP, "seller-1"))));
        const doc = bill(SHOP, "bill-customer", [NO_VAT_GOODS]);
        expect(await s.settle(s.ports.bills.issueBill(doc))).toEqual({
          status: "rejected",
          reason: "zoho_books_contact_missing",
        });
        await notIssued(s, doc);
      });
    });

    describe("payouts: a vendor's bill paid from Stripe clearing", () => {
      const vendorId = vendorContactSourceId("seller-1");
      const payoutBill = (product: Product) =>
        bill(product, "payout-1", [{ ...NO_VAT_GOODS, description: "Payout" }], vendorId);

      it("pays the whole bill once, and finds it again by reference", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.vendors.upsertVendor(contact(SHOP, vendorId))));
        const doc = payoutBill(SHOP);
        issuedOf(await s.settle(s.ports.bills.issueBill(doc)));
        const payment = must(buildBillPayment({ bill: doc, paidOn: "2026-11-20" }));
        const out = issuedOf(await s.settle(s.ports.billPayments.recordBillPayment(payment)));
        expect(out.totals).toEqual({ netPence: 10_000, vatPence: 0, grossPence: 10_000 });
        // Sent again (a replay): the same payment, never a second one.
        const again = issuedOf(await s.settle(s.ports.billPayments.recordBillPayment(payment)));
        expect(again.providerId).toBe(out.providerId);
        const found = await s.settle(s.ports.lookup.findDocument(payment));
        expect(found.status).toBe("found");
        expect("providerId" in found ? found.providerId : null).toBe(out.providerId);
        // The vendor contact is found as a vendor (its reference names it one).
        const vendor = await s.settle(s.ports.lookup.findDocument(contact(SHOP, vendorId)));
        expect(vendor.status).toBe("found");
      });

      it("refuses a payment whose bill is not in the books", async () => {
        const s = await makeSubject();
        issuedOf(await s.settle(s.ports.vendors.upsertVendor(contact(SHOP, vendorId))));
        const payment = must(buildBillPayment({ bill: payoutBill(SHOP), paidOn: "2026-11-20" }));
        expect(await s.settle(s.ports.billPayments.recordBillPayment(payment))).toEqual({
          status: "rejected",
          reason: "zoho_books_bill_missing",
        });
        await notIssued(s, payment);
      });
    });

    describe("write fence", () => {
      const lost = { mayWrite: async () => false };
      const held = { mayWrite: async () => true };
      const FENCED = { status: "rejected", reason: "zoho_books_fenced_lease_lost" };

      it("a create its fence refuses is rejected as passing, and nothing is created", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-fenced", [NO_VAT_GOODS]);
        expect(await s.settle(s.ports.invoices.issueInvoice(doc, lost))).toEqual(FENCED);
        expect(isTransientRejection(FENCED.reason)).toBe(true);
        await notIssued(s, doc);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc, held)));
      });

      it("refuses every kind's write, a contact's update included", async () => {
        const s = await withContact();
        expect(await s.settle(s.ports.contacts.upsertContact(contact(SHOP), lost))).toEqual(FENCED);
        expect(
          await s.settle(s.ports.contacts.upsertContact(contact(SHOP, "new-1"), lost)),
        ).toEqual(FENCED);
        expect(await s.settle(s.ports.vendors.upsertVendor(contact(SHOP, "v-1"), lost))).toEqual(
          FENCED,
        );
        const a = invoice(SHOP, "inv-for-pay-fenced", [NO_VAT_GOODS]);
        issuedOf(await s.settle(s.ports.invoices.issueInvoice(a)));
        const payment = must(
          buildPayment({
            product: SHOP,
            sourceId: "pay-fenced",
            contactReference: a.contactReference,
            receivedOn: "2026-11-12",
            amountPence: a.totals.grossPence,
            allocations: [{ invoiceReference: a.reference, amountPence: a.totals.grossPence }],
          }),
        );
        expect(await s.settle(s.ports.payments.recordPayment(payment, lost))).toEqual(FENCED);
        await notIssued(s, payment);
        issuedOf(await s.settle(s.ports.vendors.upsertVendor(contact(SHOP, "seller-1"))));
        const payout = bill(SHOP, "bill-fenced", [NO_VAT_GOODS]);
        expect(await s.settle(s.ports.bills.issueBill(payout, lost))).toEqual(FENCED);
        await notIssued(s, payout);
      });
    });

    describe("lookup faults", () => {
      it("an unreadable search is unavailable, never not_found", async () => {
        const s = await withContact();
        s.faults.inject("lookup_unavailable");
        const ref = invoice(SHOP, "inv-unread", [NO_VAT_GOODS]);
        expect((await s.settle(s.ports.lookup.findDocument(ref))).status).toBe("unavailable");
      });

      it("two documents for one reference are ambiguous", async () => {
        const s = await withContact();
        s.faults.inject("lookup_ambiguous");
        const ref = invoice(SHOP, "inv-amb", [NO_VAT_GOODS]);
        expect((await s.settle(s.ports.lookup.findDocument(ref))).status).toBe("ambiguous");
      });

      it("a dependency that cannot be confirmed is unknown and nothing is created", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-dep-unread", [NO_VAT_GOODS]);
        s.faults.inject("lookup_unavailable");
        expect((await s.settle(s.ports.invoices.issueInvoice(doc))).status).toBe("unknown");
        await notIssued(s, doc);
      });

      it("an ambiguous dependency is a rejection and nothing is created", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-dep-amb", [NO_VAT_GOODS]);
        s.faults.inject("lookup_ambiguous");
        expect(await s.settle(s.ports.invoices.issueInvoice(doc))).toEqual({
          status: "rejected",
          reason: "zoho_books_contact_ambiguous",
        });
        await notIssued(s, doc);
      });
    });

    describe("faults", () => {
      it("a lost answer is unknown, the document can be found, and a resend is the same document", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-lost", [NO_VAT_GOODS]);
        s.faults.inject("timeout_after_commit");
        const lost = await s.settle(s.ports.invoices.issueInvoice(doc));
        expect(lost.status).toBe("unknown");
        const found = await s.settle(s.ports.lookup.findDocument(doc));
        expect(found.status).toBe("found");
        const resent = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        if (found.status === "found") expect(resent.providerId).toBe(found.providerId);
      });

      it("a rate limit is a clean rejection and nothing is created", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-limited", [NO_VAT_GOODS]);
        s.faults.inject("rate_limited");
        expect((await s.settle(s.ports.invoices.issueInvoice(doc))).status).toBe("rejected");
        s.faults.clear();
        await notIssued(s, doc);
      });

      it("a locked period is a clean rejection and nothing is created", async () => {
        const s = await withContact();
        const doc = invoice(SHOP, "inv-locked", [NO_VAT_GOODS]);
        s.faults.inject("locked_period");
        const out = await s.settle(s.ports.invoices.issueInvoice(doc));
        expect(out.status).toBe("rejected");
        if (out.status === "rejected") expect(isLockedPeriodReason(out.reason)).toBe(true);
        await notIssued(s, doc);
      });

      it("a total that is a penny off is reported as it is, never adjusted away", async () => {
        const s = await withContact(BID);
        const doc = invoice(BID, "inv-drift", [GOODS]);
        s.faults.inject("totals_drift");
        const out = issuedOf(await s.settle(s.ports.invoices.issueInvoice(doc)));
        const match = compareWithProviderTotals(doc.totals, out.totals);
        expect(match.matches).toBe(false);
        expect(out.totals.grossPence).toBe(doc.totals.grossPence + 1);
      });
    });
  });
}

/** What the PDF contract needs: the ports, and whether a fetched PDF is a rehearsal stand-in. */
export interface PdfSubject {
  readonly ports: AccountingPorts;
  readonly rehearsal: boolean;
}

const BID_HAMMER: LineInput = {
  description: "Hammer price",
  quantity: 1,
  unitNetPence: 120_000,
  treatment: "margin_scheme",
  role: "goods",
};
const BID_PREMIUM: LineInput = {
  description: "Buyer's premium (25%)",
  quantity: 1,
  unitNetPence: 30_000,
  treatment: "margin_scheme",
  role: "goods",
};

/**
 * The stored copy's contract, for every implementation that can make one: the PDF of an invoice
 * it issued is fetched by the identity it gave, and nothing else is (a payment, a stranger's id).
 * A rehearsal says so (`rehearsal: true`), so it is never shown as the provider's own.
 */
export function runDocumentPdfContract(
  api: TestApi,
  makeSubject: () => PdfSubject | Promise<PdfSubject>,
): void {
  const { describe, it, expect } = api;

  async function issuedBidInvoice() {
    const s = await makeSubject();
    issuedOf(await s.ports.contacts.upsertContact(contact(BID)));
    const doc = invoice(BID, "pdf-1", [BID_HAMMER, BID_PREMIUM]);
    const issued = issuedOf(await s.ports.invoices.issueInvoice(doc));
    return { s, doc, issued };
  }

  describe("stored copy (PDF)", () => {
    it("fetches the PDF of an invoice it issued", async () => {
      const { s, doc, issued } = await issuedBidInvoice();
      const pdf = await s.ports.pdfs.fetchPdf(doc, issued);
      if (pdf.status !== "fetched") throw new Error(`expected fetched, got ${pdf.status}`);
      expect(pdf.contentType).toBe("application/pdf");
      expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe("%PDF-");
      expect(pdf.rehearsal).toBe(s.rehearsal);
    });

    it("fetches the PDF of a credit note it issued", async () => {
      const { s, doc } = await issuedBidInvoice();
      const note = must(
        buildCreditNoteFor(doc, {
          sourceId: "pdf-cn-1",
          issuedOn: "2026-11-13",
          buckets: {
            paidGoodsPence: doc.totals.grossPence,
            paidDeliveryPence: 0,
            refundedGoodsPence: 0,
            refundedDeliveryPence: 0,
          },
          request: { goodsPence: 6_000, deliveryPence: 0 },
          priorCredits: [],
        }),
      );
      const issued = issuedOf(await s.ports.creditNotes.issueCreditNote(note));
      const pdf = await s.ports.pdfs.fetchPdf(note, issued);
      if (pdf.status !== "fetched") throw new Error(`expected fetched, got ${pdf.status}`);
      expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe("%PDF-");
      expect(pdf.rehearsal).toBe(s.rehearsal);
    });

    it("has no PDF for a document it did not issue under that identity", async () => {
      const { s, doc, issued } = await issuedBidInvoice();
      const stranger = { ...issued, providerId: "someone-else" };
      expect((await s.ports.pdfs.fetchPdf(doc, stranger)).status).toBe("unavailable");
    });

    it("has no PDF for a payment", async () => {
      const { s, doc } = await issuedBidInvoice();
      const payment = must(
        buildPayment({
          product: BID,
          sourceId: "pdf-pay-1",
          contactReference: doc.contactReference,
          receivedOn: "2026-11-12",
          amountPence: doc.totals.grossPence,
          allocations: [{ invoiceReference: doc.reference, amountPence: doc.totals.grossPence }],
        }),
      );
      const recorded = issuedOf(await s.ports.payments.recordPayment(payment));
      expect((await s.ports.pdfs.fetchPdf(payment, recorded)).status).toBe("unavailable");
    });
  });
}
