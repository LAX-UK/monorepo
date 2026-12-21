import { buildContact, buildInvoice } from "@auction/accounting-domain";
import { createZohoBooksDryRunAdapter } from "@auction/accounting-zoho-books";
import { InMemoryTokenStore } from "@auction/accounting-zoho-books/testing";
import { describe, expect, it, vi } from "vitest";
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
import {
  type BooksAccountingEnv,
  type BooksHttpDeps,
  createBooksAccountingAdapters,
} from "./create-books-accounting-adapters.js";

function invoiceFor(product: "bid" | "shop", sourceId: string, buyer = sourceId) {
  const contact = buildContact({ product, sourceId: `buyer-${buyer}`, name: "A Buyer" });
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

async function setup(input: {
  environment: "test" | "live";
  binding: Parameters<typeof createBooksAccountingAdapters>[1];
  connected?: string[];
  env?: Partial<BooksAccountingEnv>;
}) {
  const books = simulatedBooks();
  const tokenStore = await connectedStore(...(input.connected ?? []));
  const http: BooksHttpDeps = { redis: allowingRedis(), tokenStore, transport: books };
  const env = { ZOHO_BOOKS_ORG_CONFIG: orgConfig(input.environment), ...SIGN_IN, ...input.env };
  const built = createBooksAccountingAdapters(env, input.binding, http);
  return { built, books, tokenStore };
}

describe("composing the Books adapters per mode", () => {
  it("with nothing bound, builds only the dry run: no writing mode has an adapter", async () => {
    for (const environment of ["test", "live"] as const) {
      const { built } = await setup({ environment, binding: {} });
      expect(Object.keys(built?.byMode ?? {})).toEqual(["dry_run"]);
    }
  });

  it("builds test_org once organisations are bound to it, and not live", async () => {
    const { built } = await setup({
      environment: "test",
      binding: { test_org: { bid: BID_ORG_ID, shop: SHOP_ORG_ID } },
    });
    expect(Object.keys(built?.byMode ?? {}).sort()).toEqual(["dry_run", "test_org"]);
    expect(built?.byMode.test_org?.destination.destinationFor("bid")).toEqual({
      kind: "organisation",
      organisationId: BID_ORG_ID,
    });
  });

  it("builds live once organisations are bound to it, and not test_org", async () => {
    const { built } = await setup({
      environment: "live",
      binding: { live: { bid: BID_ORG_ID, shop: SHOP_ORG_ID } },
    });
    expect(Object.keys(built?.byMode ?? {}).sort()).toEqual(["dry_run", "live"]);
  });

  it("builds nothing for a mode bound only to organisations these settings do not configure", async () => {
    const { built } = await setup({
      environment: "test",
      binding: { test_org: { bid: "9000000099999" } },
    });
    expect(Object.keys(built?.byMode ?? {})).toEqual(["dry_run"]);
  });

  it("keeps the rehearsal adapter for the dry run, with no HTTP behind it", async () => {
    const { built, books } = await setup({
      environment: "test",
      binding: { test_org: { bid: BID_ORG_ID } },
    });
    const { contact } = invoiceFor("bid", "dry-1");
    const outcome = await built?.byMode.dry_run?.contacts.upsertContact(contact);
    expect(outcome?.status).toBe("issued");
    expect(books.requests).toHaveLength(0);
    expect(createZohoBooksDryRunAdapter).toBeTypeOf("function");
  });

  it("builds no HTTP adapter without HTTP dependencies, whatever is bound", () => {
    const built = createBooksAccountingAdapters(
      { ZOHO_BOOKS_ORG_CONFIG: orgConfig("test"), ...SIGN_IN },
      { test_org: { bid: BID_ORG_ID } },
    );
    expect(Object.keys(built?.byMode ?? {})).toEqual(["dry_run"]);
  });

  it("sends only to the bound organisation: the other product's documents are refused unsent", async () => {
    const { built, books } = await setup({
      environment: "test",
      binding: { test_org: { bid: BID_ORG_ID } },
      connected: [BID_ORG_ID, SHOP_ORG_ID],
    });
    const ports = built?.byMode.test_org;
    const bid = invoiceFor("bid", "bound-1");
    const shop = invoiceFor("shop", "unbound-1");

    expect((await ports?.contacts.upsertContact(bid.contact))?.status).toBe("issued");
    expect((await ports?.invoices.issueInvoice(bid.invoice))?.status).toBe("issued");
    const refusedContact = await ports?.contacts.upsertContact(shop.contact);
    const refusedInvoice = await ports?.invoices.issueInvoice(shop.invoice);

    expect(refusedContact).toEqual({ status: "rejected", reason: "zoho_books_writes_disabled" });
    expect(refusedInvoice).toEqual({ status: "rejected", reason: "zoho_books_writes_disabled" });
    expect(organisationsReached(books.requests)).toEqual([BID_ORG_ID]);
    expect(built?.destinations.test_org).toEqual({ bid: BID_ORG_ID });
  });
});

/**
 * Why nothing was sent: a refused write says so as its `reason`, and a lookup that could not run
 * first (the contact check before a send) says so as its `detail`. Either way it is not `issued`.
 */
function whyNotSent(outcome: { status: string; reason?: string; detail?: string } | undefined) {
  return { notIssued: outcome?.status !== "issued", why: outcome?.reason ?? outcome?.detail };
}

describe("a bound mode that cannot sign in", () => {
  const binding = { test_org: { bid: BID_ORG_ID } };

  it("refuses with 'not connected' when the organisation has no connection, sending nothing", async () => {
    const { built, books } = await setup({ environment: "test", binding, connected: [] });
    const { contact } = invoiceFor("bid", "nc-1");

    const outcome = await built?.byMode.test_org?.contacts.upsertContact(contact);

    expect(whyNotSent(outcome)).toEqual({ notIssued: true, why: "zoho_books_auth_not_connected" });
    expect(books.requests).toHaveLength(0);
  });

  it("refuses with 'reconnect required' when the connection needs reconnecting, sending nothing", async () => {
    const { built, books, tokenStore } = await setup({
      environment: "test",
      binding,
      connected: [BID_ORG_ID],
    });
    const stored = await tokenStore.load(BID_ORG_ID);
    await tokenStore.markNeedsReauth(BID_ORG_ID, stored?.version ?? "", "zoho_books_invalid_grant");
    const { contact } = invoiceFor("bid", "ra-1");

    const outcome = await built?.byMode.test_org?.contacts.upsertContact(contact);

    expect(whyNotSent(outcome)).toEqual({
      notIssued: true,
      why: "zoho_books_auth_reauth_required",
    });
    expect(books.requests).toHaveLength(0);
  });

  it("notices a reconnect flag raised after the first send, not only at the first token", async () => {
    const { built, books, tokenStore } = await setup({
      environment: "test",
      binding,
      connected: [BID_ORG_ID],
    });
    const first = invoiceFor("bid", "later-1");
    expect((await built?.byMode.test_org?.contacts.upsertContact(first.contact))?.status).toBe(
      "issued",
    );
    const writesBefore = books.requests.filter((r) => r.method !== "GET").length;
    const stored = await tokenStore.load(BID_ORG_ID);
    await tokenStore.markNeedsReauth(BID_ORG_ID, stored?.version ?? "", "zoho_books_invalid_grant");

    const second = invoiceFor("bid", "later-2", "later-1");
    const outcome = await built?.byMode.test_org?.invoices.issueInvoice(second.invoice);

    expect(whyNotSent(outcome)).toEqual({
      notIssued: true,
      why: "zoho_books_auth_reauth_required",
    });
    // Lookups may still run; no create or update goes out.
    expect(books.requests.filter((r) => r.method !== "GET")).toHaveLength(writesBefore);
  });

  it("is not a transient refusal: it waits for a person, not for a retry", async () => {
    const { built } = await setup({ environment: "test", binding, connected: [] });
    const { contact } = invoiceFor("bid", "tr-1");
    const outcome = await built?.byMode.test_org?.contacts.upsertContact(contact);
    const { why } = whyNotSent(outcome);
    expect(built?.transientErrorPrefixes.some((p) => why?.startsWith(p))).toBe(false);
  });

  it("refuses with 'client not configured' when the sign-in settings are missing, sending nothing", async () => {
    const books = simulatedBooks();
    const built = createBooksAccountingAdapters(
      { ZOHO_BOOKS_ORG_CONFIG: orgConfig("test") },
      binding,
      { redis: allowingRedis(), tokenStore: new InMemoryTokenStore(), transport: books },
    );
    const { contact } = invoiceFor("bid", "cfg-1");

    const outcome = await built?.byMode.test_org?.contacts.upsertContact(contact);

    expect(whyNotSent(outcome)).toEqual({
      notIssued: true,
      why: "zoho_books_auth_client_not_configured",
    });
    expect(books.requests).toHaveLength(0);
  });

  it("answers with the sign-in refusal before the budget is touched: no budget alert", async () => {
    const books = simulatedBooks();
    const redis = allowingRedis();
    const consumed = vi.spyOn(redis, "eval");
    const events: string[] = [];
    const built = createBooksAccountingAdapters(
      { ZOHO_BOOKS_ORG_CONFIG: orgConfig("test") },
      binding,
      {
        redis,
        tokenStore: new InMemoryTokenStore(),
        transport: books,
        logger: { log: (_level, event) => events.push(event) },
      },
    );
    const { contact } = invoiceFor("bid", "cfg-2");

    const outcome = await built?.byMode.test_org?.contacts.upsertContact(contact);

    expect(whyNotSent(outcome).why).toBe("zoho_books_auth_client_not_configured");
    expect(whyNotSent(outcome).why).not.toContain("budget");
    expect(events.filter((e) => e.includes("budget"))).toEqual([]);
    expect(consumed).not.toHaveBeenCalled();
  });

  it("a token store that cannot be read is a transient refusal, sending nothing", async () => {
    const { built, books, tokenStore } = await setup({
      environment: "test",
      binding,
      connected: [BID_ORG_ID],
    });
    vi.spyOn(tokenStore, "load").mockRejectedValue(new Error("connection reset"));
    const { contact } = invoiceFor("bid", "blip-1");

    const outcome = await built?.byMode.test_org?.contacts.upsertContact(contact);

    const { why } = whyNotSent(outcome);
    expect(why).toBe("zoho_books_auth_token_store_unavailable");
    expect(built?.transientErrorPrefixes.some((p) => why?.startsWith(p))).toBe(true);
    expect(books.requests).toHaveLength(0);
  });

  it("refuses to start on a Books host that is not the EU one", async () => {
    await expect(
      setup({
        environment: "test",
        binding,
        env: { ZOHO_BOOKS_API_BASE_URL: "https://example.test/api/v3" },
      }),
    ).rejects.toThrow("zoho_books_config_api_base_url_not_allowed");
  });

  it("never touches the network when the transport is replaced", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { built } = await setup({ environment: "test", binding, connected: [BID_ORG_ID] });
    const { contact } = invoiceFor("bid", "net-1");
    await built?.byMode.test_org?.contacts.upsertContact(contact);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
