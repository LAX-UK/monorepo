import {
  type Invoice,
  type IssuedDocument,
  buildContact,
  buildInvoice,
  buildPayment,
} from "@auction/accounting-domain";
import { describe, expect, it } from "vitest";
import { ZohoNotFoundError, ZohoUnknownError, zohoFail, zohoOk } from "../errors.js";
import { BID_ORG_ID, testOrgConfigs } from "../testing/index.js";
import type { ZohoApi } from "./api.js";
import { ZohoDocumentPdfGateway } from "./pdf.js";
import { ZOHO_BOOKS_REJECTIONS as R } from "./rejections.js";

const unwrap = <T>(r: { ok: true; value: T } | { ok: false; refusal: { code: string } }): T => {
  if (!r.ok) throw new Error(r.refusal.code);
  return r.value;
};

const buyer = unwrap(buildContact({ product: "bid", sourceId: "b-1", name: "Buyer", email: null }));
const invoice: Invoice = unwrap(
  buildInvoice({
    product: "bid",
    sourceId: "inv-pdf",
    contactReference: buyer.reference,
    issuedOn: "2026-11-12",
    dueOn: "2026-11-26",
    lines: [
      {
        description: "Hammer price",
        quantity: 1,
        unitNetPence: 10_000,
        treatment: "margin_scheme",
        role: "goods",
      },
    ],
  }),
);
const issued: IssuedDocument = {
  number: "INV-000001",
  providerId: "7000000000042",
  pdfRef: "/invoices/7000000000042",
  totals: invoice.totals,
};

const PAGE = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");

interface Call {
  readonly organizationId: string;
  readonly path: string;
  readonly query: unknown;
}

function gatewayOver(reply: Awaited<ReturnType<ZohoApi["getPdf"]>>) {
  const calls: Call[] = [];
  const api = {
    getPdf: async (organizationId: string, path: string, query?: unknown) => {
      calls.push({ organizationId, path, query });
      return reply;
    },
  } as unknown as ZohoApi;
  return { calls, gateway: new ZohoDocumentPdfGateway(api, testOrgConfigs()) };
}

describe("ZohoDocumentPdfGateway", () => {
  it("asks for the invoice's PDF in its own organisation, by the id Books gave it", async () => {
    const { calls, gateway } = gatewayOver(
      zohoOk({ bytes: PAGE, contentType: "application/pdf" as const }),
    );
    expect(await gateway.fetchPdf(invoice, issued)).toEqual({
      status: "fetched",
      bytes: PAGE,
      contentType: "application/pdf",
      rehearsal: false,
    });
    expect(calls).toEqual([
      { organizationId: BID_ORG_ID, path: "/invoices/7000000000042", query: { accept: "pdf" } },
    ]);
  });

  it("is unavailable, with Books' reason and no text of its own, when the read fails", async () => {
    const { gateway } = gatewayOver(zohoFail(new ZohoNotFoundError({ code: "not_found" })));
    expect(await gateway.fetchPdf(invoice, issued)).toEqual({
      status: "unavailable",
      reason: "zoho_books_not_found_not_found",
    });
    const unknown = gatewayOver(
      zohoFail(new ZohoUnknownError({ code: "unexpected_content_type" })),
    );
    expect((await unknown.gateway.fetchPdf(invoice, issued)).status).toBe("unavailable");
  });

  it("does not store bytes that are not a PDF", async () => {
    const { gateway } = gatewayOver(
      zohoOk({
        bytes: new TextEncoder().encode("<html>"),
        contentType: "application/pdf" as const,
      }),
    );
    expect(await gateway.fetchPdf(invoice, issued)).toEqual({
      status: "unavailable",
      reason: R.pdfInvalid,
    });
  });

  it("asks for nothing when the document is not an invoice or credit note", async () => {
    const { calls, gateway } = gatewayOver(
      zohoOk({ bytes: PAGE, contentType: "application/pdf" as const }),
    );
    const payment = unwrap(
      buildPayment({
        product: "bid",
        sourceId: "pay-1",
        contactReference: buyer.reference,
        receivedOn: "2026-11-12",
        amountPence: 100,
        allocations: [{ invoiceReference: invoice.reference, amountPence: 100 }],
      }),
    );
    expect(await gateway.fetchPdf(payment, issued)).toEqual({
      status: "unavailable",
      reason: R.pdfNotAvailable,
    });
    expect(calls).toEqual([]);
  });

  it("asks for nothing for a document whose entity disagrees with its product", async () => {
    const { calls, gateway } = gatewayOver(
      zohoOk({ bytes: PAGE, contentType: "application/pdf" as const }),
    );
    const mismatched = { ...invoice, entity: "london_art_exchange" } as Invoice;
    expect(await gateway.fetchPdf(mismatched, issued)).toEqual({
      status: "unavailable",
      reason: R.entityMismatch,
    });
    expect(calls).toEqual([]);
  });
});
