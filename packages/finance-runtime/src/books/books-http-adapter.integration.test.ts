import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  bookedOn,
  buildContact,
  buildInvoice,
  isLockedPeriodReason,
} from "@auction/accounting-domain";
import { type TransportRequest, createFetchTransport } from "@auction/accounting-zoho-books";
import type { SimulatedBooks } from "@auction/accounting-zoho-books/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  BID_ORG_ID,
  SHOP_ORG_ID,
  SIGN_IN,
  allowingRedis,
  connectedStore,
  orgConfig,
  organisationsReached,
  simulatedBooks,
} from "./compose-http-adapters.test-support.js";
import { createBooksAccountingAdapters } from "./create-books-accounting-adapters.js";

/**
 * The composed adapter, its Redis-limited client and the real fetch transport, talking over a
 * socket to a stub server on the loopback that stands in for Books. Every request is sent to the
 * stub whatever host the client was built for; nothing here can reach Zoho.
 */
describe("composed Books HTTP adapter over a local stub", () => {
  let server: Server;
  let port: number;
  let books: SimulatedBooks;
  const seen: { request: TransportRequest; organisation: string | null }[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      void serve(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  beforeEach(() => {
    books = simulatedBooks();
    seen.length = 0;
  });

  async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString("utf8");
    const request: TransportRequest = {
      method: req.method as TransportRequest["method"],
      url: `https://books.zoho.eu${req.url}`,
      headers: req.headers as Record<string, string>,
      ...(body ? { body } : {}),
    };
    seen.push({
      request,
      organisation: new URL(request.url).searchParams.get("organization_id"),
    });
    const answer = await books.send(request);
    const bytes = Buffer.from(answer.body);
    res.writeHead(answer.status, {
      "content-length": bytes.byteLength,
      "content-type": "application/json",
      ...answer.headers,
    });
    res.end(bytes);
  }

  const toLocalStub: typeof fetch = (input, init) => {
    const url = new URL(String(input));
    return fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, init);
  };

  async function compose(connected: string[], bound = { bid: BID_ORG_ID }) {
    const tokenStore = await connectedStore(...connected);
    return createBooksAccountingAdapters(
      { ZOHO_BOOKS_ORG_CONFIG: orgConfig("test"), ...SIGN_IN },
      { test_org: bound },
      {
        redis: allowingRedis(),
        tokenStore,
        transport: createFetchTransport({ maxResponseBytes: 1_000_000, fetchImpl: toLocalStub }),
      },
    );
  }

  function documents(product: "bid" | "shop", sourceId: string) {
    const contact = buildContact({ product, sourceId: `buyer-${sourceId}`, name: "A Buyer" });
    if (!contact.ok) throw new Error(contact.refusal.message);
    const invoice = buildInvoice({
      product,
      sourceId,
      contactReference: contact.value.reference,
      issuedOn: "2026-11-12",
      dueOn: "2026-11-26",
      lines: [
        {
          description: "Print",
          quantity: 1,
          unitNetPence: 10_000,
          treatment: "outside_scope",
          role: "goods",
        },
      ],
    });
    if (!invoice.ok) throw new Error(invoice.refusal.message);
    return { contact: contact.value, invoice: invoice.value };
  }

  it("issues an invoice in the bound organisation, with the stored token, and nowhere else", async () => {
    const built = await compose([BID_ORG_ID]);
    const ports = built?.byMode.test_org;
    const { contact, invoice } = documents("bid", "it-1");

    expect((await ports?.contacts.upsertContact(contact))?.status).toBe("issued");
    const outcome = await ports?.invoices.issueInvoice(invoice);

    expect(outcome?.status).toBe("issued");
    const writes = seen.filter(({ request }) => request.method === "POST");
    expect(writes.map(({ request }) => new URL(request.url).pathname)).toContain(
      "/api/v3/invoices",
    );
    expect(organisationsReached(seen.map(({ request }) => request))).toEqual([BID_ORG_ID]);
    for (const { request } of seen.filter(({ organisation }) => organisation)) {
      expect(request.headers.authorization).toBe("Zoho-oauthtoken simulated-access-token");
    }
  });

  it("answers a resend with the invoice already in Books, not a second one", async () => {
    const built = await compose([BID_ORG_ID]);
    const ports = built?.byMode.test_org;
    const { contact, invoice } = documents("bid", "it-2");
    await ports?.contacts.upsertContact(contact);

    const first = await ports?.invoices.issueInvoice(invoice);
    const again = await ports?.invoices.issueInvoice(invoice);

    expect(first?.status).toBe("issued");
    expect(again?.status).toBe("issued");
    // Books refuses the second create as a duplicate of our reference; the adapter adopts the first.
    expect(again).toEqual(first);
  });

  it("sends a locked-period refusal again booked on the new day, under the same reference", async () => {
    const built = await compose([BID_ORG_ID]);
    const ports = built?.byMode.test_org;
    const { contact, invoice } = documents("bid", "it-5");
    await ports?.contacts.upsertContact(contact);

    books.faults.inject("locked_period");
    const refused = await ports?.invoices.issueInvoice(invoice);
    const again = await ports?.invoices.issueInvoice(
      bookedOn(invoice, "2027-01-05") as typeof invoice,
    );

    expect(refused?.status === "rejected" && isLockedPeriodReason(refused.reason)).toBe(true);
    expect(again?.status).toBe("issued");
    const bodies = seen
      .filter(({ request }) => request.method === "POST")
      .filter(({ request }) => new URL(request.url).pathname === "/api/v3/invoices")
      .map(({ request }) => JSON.parse(request.body ?? "{}") as Record<string, unknown>);
    expect(bodies).toHaveLength(2);
    const [first, second] = bodies;
    expect(first).toMatchObject({ date: "2026-11-12", due_date: "2026-11-26" });
    expect(second).toEqual({ ...first, date: "2027-01-05", due_date: "2027-01-05" });
  });

  it("sends no create or update for a product that is not bound, and no request to its organisation", async () => {
    const built = await compose([BID_ORG_ID, SHOP_ORG_ID]);
    const { contact, invoice } = documents("shop", "it-3");

    const contactOutcome = await built?.byMode.test_org?.contacts.upsertContact(contact);
    const invoiceOutcome = await built?.byMode.test_org?.invoices.issueInvoice(invoice);

    expect(contactOutcome).toEqual({ status: "rejected", reason: "zoho_books_writes_disabled" });
    expect(invoiceOutcome).toEqual({ status: "rejected", reason: "zoho_books_writes_disabled" });
    expect(seen.filter(({ request }) => request.method !== "GET")).toHaveLength(0);
  });

  it("sends no create or update while the organisation is not connected", async () => {
    const built = await compose([]);
    const { contact } = documents("bid", "it-4");

    const outcome = await built?.byMode.test_org?.contacts.upsertContact(contact);

    expect(outcome?.status).not.toBe("issued");
    expect(seen).toHaveLength(0);
  });
});
