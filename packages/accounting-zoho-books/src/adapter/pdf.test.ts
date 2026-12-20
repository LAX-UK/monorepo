import {
  type Invoice,
  type IssuedDocument,
  buildContact,
  buildInvoice,
  buildPayment,
} from "@auction/accounting-domain";
import { describe, expect, it } from "vitest";
import { InMemoryCallBudget } from "../call-budget.js";
import {
  ZohoAuthError,
  ZohoBudgetExhaustedError,
  ZohoNetworkError,
  ZohoNotFoundError,
  ZohoRateLimitedError,
  ZohoServerError,
  ZohoUnknownError,
  ZohoValidationError,
  zohoFail,
  zohoOk,
} from "../errors.js";
import type { CallBudget } from "../ports.js";
import { FakeClock } from "../testing/fake-clock.js";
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
  const budget = new InMemoryCallBudget(new FakeClock(), 10_000);
  return { calls, gateway: new ZohoDocumentPdfGateway(api, testOrgConfigs(), budget) };
}

/** An api that counts each call against the budget it is given, as the client does, and fails. */
function failingApi(): { api: ZohoApi; sent: () => number } {
  let sent = 0;
  const api = {
    getPdf: async (
      organizationId: string,
      _path: string,
      _query?: unknown,
      options?: { budget?: CallBudget },
    ) => {
      const decision = await options?.budget?.consume(organizationId);
      if (decision && !decision.allowed) {
        return zohoFail(new ZohoBudgetExhaustedError({ code: "daily_budget" }));
      }
      sent += 1;
      return zohoFail(new ZohoNotFoundError({ code: "not_found" }));
    },
  } as unknown as ZohoApi;
  return { api, sent: () => sent };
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
    for (const init of [
      { code: "invalid_request", httpStatus: 400 },
      { code: "invalid_request", httpStatus: 422 },
      { code: "bad_path" },
    ]) {
      const validation = gatewayOver(zohoFail(new ZohoValidationError(init)));
      expect(await validation.gateway.fetchPdf(invoice, issued)).toEqual({
        status: "unavailable",
        reason: `zoho_books_validation_${init.code}`,
      });
    }
    for (const code of ["unexpected_content_type", "empty_pdf"]) {
      const unknown = gatewayOver(zohoFail(new ZohoUnknownError({ code })));
      expect(await unknown.gateway.fetchPdf(invoice, issued)).toEqual({
        status: "unavailable",
        reason: `zoho_books_unknown_${code}`,
      });
    }
  });

  it("marks a failure that is not the document's as transient", async () => {
    for (const error of [
      new ZohoNetworkError({ code: "timeout" }),
      new ZohoAuthError({ code: "reauth_required" }),
      new ZohoServerError({ code: "http_500", httpStatus: 500 }),
      new ZohoRateLimitedError({ code: "rate_limited" }),
      new ZohoUnknownError({ code: "unexpected" }),
      new ZohoValidationError({ code: "bad_organization_id" }),
      new ZohoValidationError({ code: "http_402", httpStatus: 402 }),
      new ZohoValidationError({ code: "http_405", httpStatus: 405 }),
      new ZohoValidationError({ code: "rejected_by_zoho", httpStatus: 200, zohoCode: 14 }),
    ]) {
      const { gateway } = gatewayOver(zohoFail(error));
      expect(await gateway.fetchPdf(invoice, issued)).toEqual({
        status: "unavailable",
        reason: error.reason,
        transient: true,
      });
    }
  });

  it("marks a missing organisation as transient: configuration, not the document", async () => {
    const api = {
      getPdf: async () => zohoOk({ bytes: PAGE, contentType: "application/pdf" as const }),
    };
    const gateway = new ZohoDocumentPdfGateway(
      api as unknown as ZohoApi,
      {},
      new InMemoryCallBudget(new FakeClock(), 10),
    );
    expect(await gateway.fetchPdf(invoice, issued)).toEqual({
      status: "unavailable",
      reason: R.organisationNotConfigured,
      transient: true,
    });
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

  it("asks for nothing, and counts it as the document's fault, when its entity disagrees with its product", async () => {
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

  it("is budget_spent, not unavailable, when the share of the day's calls is used", async () => {
    const { gateway } = gatewayOver(zohoFail(new ZohoBudgetExhaustedError({ code: "daily" })));
    expect(await gateway.fetchPdf(invoice, issued)).toEqual({ status: "budget_spent" });
  });

  it("asks within a share of the daily budget, never the whole of it", async () => {
    let given: CallBudget | undefined;
    const api = {
      getPdf: async (_o: string, _p: string, _q?: unknown, options?: { budget?: CallBudget }) => {
        given = options?.budget;
        return zohoOk({ bytes: PAGE, contentType: "application/pdf" as const });
      },
    } as unknown as ZohoApi;
    const shared = new InMemoryCallBudget(new FakeClock(), 1_000);
    await new ZohoDocumentPdfGateway(api, testOrgConfigs(), shared).fetchPdf(invoice, issued);
    expect(given).toBeDefined();
    expect(given).not.toBe(shared);
  });

  it("lets a PDF that never arrives spend no more than its share of the day", async () => {
    const clock = new FakeClock();
    const shared = new InMemoryCallBudget(clock, 1_000);
    const { api, sent } = failingApi();
    const gateway = new ZohoDocumentPdfGateway(api, testOrgConfigs(), shared, {
      allowance: { maxCalls: 5, keepFree: 100 },
      now: () => clock.now(),
    });
    const outcomes = [];
    for (let attempt = 0; attempt < 50; attempt += 1) {
      outcomes.push(await gateway.fetchPdf(invoice, issued));
    }
    expect(sent()).toBe(5);
    expect(outcomes.filter((o) => o.status === "unavailable")).toHaveLength(5);
    expect(outcomes.filter((o) => o.status === "budget_spent")).toHaveLength(45);
    // What is left of the day's budget is what sending needs: 1000 - 5 taken - 1 refused.
    const left = await shared.consume(BID_ORG_ID);
    expect(left.allowed && left.used).toBeLessThanOrEqual(6 + 1);
  });

  it("keeps part of the day's budget free for sending", async () => {
    const clock = new FakeClock();
    const shared = new InMemoryCallBudget(clock, 20);
    const { api, sent } = failingApi();
    const gateway = new ZohoDocumentPdfGateway(api, testOrgConfigs(), shared, {
      allowance: { maxCalls: 500, keepFree: 15 },
      now: () => clock.now(),
    });
    for (let attempt = 0; attempt < 30; attempt += 1) await gateway.fetchPdf(invoice, issued);
    expect(sent()).toBeLessThanOrEqual(5);
  });

  it("stops touching the shared budget after the first refusal that keeps the reserve free", async () => {
    const clock = new FakeClock();
    const inner = new InMemoryCallBudget(clock, 20);
    let consumed = 0;
    const shared: CallBudget = {
      consume: (organizationId) => {
        consumed += 1;
        return inner.consume(organizationId);
      },
    };
    const { api } = failingApi();
    const gateway = new ZohoDocumentPdfGateway(api, testOrgConfigs(), shared, {
      allowance: { maxCalls: 500, keepFree: 15 },
      now: () => clock.now(),
    });
    let refused: Awaited<ReturnType<typeof gateway.fetchPdf>> | undefined;
    while (refused === undefined) {
      const outcome = await gateway.fetchPdf(invoice, issued);
      if (outcome.status === "budget_spent") refused = outcome;
    }
    const countAfterRefusal = consumed;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      expect((await gateway.fetchPdf(invoice, issued)).status).toBe("budget_spent");
    }
    expect(consumed).toBe(countAfterRefusal);
  });
});
