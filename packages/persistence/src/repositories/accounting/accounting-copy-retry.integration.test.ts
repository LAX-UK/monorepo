import { randomUUID } from "node:crypto";
import {
  type AccountingDocument,
  type Invoice,
  type Result,
  buildContact,
  buildInvoice,
} from "@auction/accounting-domain";
import { closeDb, createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { holdAccountingTablesLock } from "../../testing/accounting-tables-lock.js";
import { createAccountingRepositories } from "./create-accounting-repositories.js";
import { DrizzleAccountingDocumentCopies } from "./drizzle-accounting-document-copies.js";

const OWNER_URL = process.env.DATABASE_URL;
const WORKER_URL = process.env.DATABASE_URL_WORKER;
const HAS_DB = Boolean(OWNER_URL);

const SCHEDULE = { baseMs: 1_000, maxMs: 8_000, maxAttempts: 3 };
const T0 = new Date("2031-06-01T12:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

function must<T, C extends string>(result: Result<T, C>): T {
  if (!result.ok) throw new Error(`${result.refusal.code}: ${result.refusal.message}`);
  return result.value;
}
const newId = () => randomUUID().replaceAll("-", "").slice(0, 16);

function invoiceWithContact(): { contact: AccountingDocument; invoice: Invoice } {
  const contact = must(
    buildContact({ product: "bid", sourceId: newId(), name: "Retry buyer", email: null }),
  );
  const invoice = must(
    buildInvoice({
      product: "bid",
      sourceId: newId(),
      contactReference: contact.reference,
      issuedOn: "2031-06-01",
      dueOn: "2031-06-15",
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
  return { contact, invoice };
}

holdAccountingTablesLock({ beforeAll, afterAll });

describe.skipIf(!HAS_DB)("stored copy retries (integration)", { timeout: 60_000 }, () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const owner = createDb(OWNER_URL!);
  // As the worker role when it is configured, so the grants are exercised too.
  const worker = createDb(WORKER_URL || (OWNER_URL as string));
  const registry = createAccountingRepositories(worker, { now: () => T0 });
  let now = T0;
  const copies = new DrizzleAccountingDocumentCopies(worker, { now: () => now }, SCHEDULE);

  beforeAll(async () => {
    await owner.execute(sql`
      insert into accounting_source_setting (product, xero_mode, books_mode) values
        ('bid', 'off', 'dry_run'), ('shop', 'off', 'off'), ('lax_art', 'off', 'off')
      on conflict (product) do update
        set xero_mode = excluded.xero_mode, books_mode = excluded.books_mode`);
  });
  afterAll(async () => {
    await owner.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
    await closeDb(owner);
    await closeDb(worker);
  });

  /** An issued Bid invoice with no copy, aimed at the dry run. */
  async function issuedInvoice(): Promise<string> {
    const { contact, invoice } = invoiceWithContact();
    for (const document of [contact, invoice]) {
      const row = must(
        await registry.registry.register({ document, sourceEventRef: `evt-${newId()}` }),
      ).stored;
      await owner.execute(sql`
        update accounting_document
           set state = 'issued', provider = 'books', attempts = 1,
               lease_token = null, lease_expires_at = null,
               provider_id = ${`bk-${newId()}`}, provider_number = 'DRY-RUN'
         where id = ${row.id}`);
      if (document === invoice) return row.id;
    }
    throw new Error("unreachable");
  }

  const listed = async (id: string) =>
    (await copies.listUncopied(["dry_run"], 10_000)).documents.some((d) => d.id === id);

  it("lists an invoice with no copy, then not before its back-off has passed", async () => {
    const id = await issuedInvoice();
    now = T0;
    expect(await listed(id)).toBe(true);

    const first = await copies.recordFailure(id, "zoho_books_pdf_not_available", T0);
    expect(first).toEqual({ attempts: 1, nextAttemptAt: at(1_000), gaveUp: false });
    expect(await listed(id)).toBe(false);
    now = at(999);
    expect(await listed(id)).toBe(false);
    now = at(1_000);
    expect(await listed(id)).toBe(true);

    // The wait doubles, up to the cap's last attempt.
    const second = await copies.recordFailure(id, "zoho_books_pdf_not_available", at(1_000));
    expect(second).toEqual({ attempts: 2, nextAttemptAt: at(3_000), gaveUp: false });
    now = at(2_999);
    expect(await listed(id)).toBe(false);
    now = at(3_000);
    expect(await listed(id)).toBe(true);
  });

  it("stops listing an invoice for good at the cap, and names it as given up", async () => {
    const id = await issuedInvoice();
    now = T0;
    await copies.recordFailure(id, "zoho_books_not_found_not_found", at(0));
    await copies.recordFailure(id, "zoho_books_not_found_not_found", at(1_000));
    const last = await copies.recordFailure(id, "zoho_books_not_found_not_found", at(3_000));
    expect(last).toMatchObject({ attempts: 3, gaveUp: true });
    expect((await copies.listGivenUp(["dry_run"], 10_000)).map((g) => g.documentId)).toContain(id);

    // Years later: still not listed, and the row says why.
    now = at(365 * 24 * 60 * 60 * 1000);
    expect(await listed(id)).toBe(false);
    const given = (await copies.listGivenUp(["dry_run"], 10_000)).find((g) => g.documentId === id);
    expect(given).toMatchObject({
      attempts: 3,
      lastReason: "zoho_books_not_found_not_found",
      gaveUpAt: at(3_000),
    });
    // A further failure (a person fetched it by hand and it still fails) never un-gives-up.
    expect(await copies.recordFailure(id, "x", now)).toMatchObject({ attempts: 4, gaveUp: true });
    expect(await listed(id)).toBe(false);
  });

  it("does not list a document that is not aimed at the modes asked for", async () => {
    const id = await issuedInvoice();
    for (let n = 0; n < 3; n += 1) await copies.recordFailure(id, "zoho_books_x", at(n));
    expect((await copies.listGivenUp(["live"], 10_000)).map((g) => g.documentId)).not.toContain(id);
    expect(await copies.listGivenUp([], 10)).toEqual([]);
  });

  it("drops a given-up document from the list once a copy is stored for it", async () => {
    const id = await issuedInvoice();
    for (let n = 0; n < 3; n += 1) await copies.recordFailure(id, "zoho_books_x", at(n));
    await owner.execute(sql`
      insert into accounting_document_copy (document_id, storage_key, byte_size, sha256, rehearsal)
      values (${id}, ${`fixture/${id}.pdf`}, 100, ${"a".repeat(64)}, true)`);
    expect((await copies.listGivenUp(["dry_run"], 10_000)).map((g) => g.documentId)).not.toContain(
      id,
    );
    expect(await listed(id)).toBe(false);
  });

  it("keeps only a code as the reason, never free text", async () => {
    const id = await issuedInvoice();
    await copies.recordFailure(id, "Books said: Invoice 123 for Jane Doe", T0);
    const rows = await owner.execute<{ last_reason: string }>(
      sql`select last_reason from accounting_document_copy_attempt where document_id = ${id}`,
    );
    expect(rows.rows).toEqual([{ last_reason: "unknown" }]);
  });

  it("the worker cannot rewrite the document or delete a failure", async () => {
    if (!WORKER_URL) return;
    const id = await issuedInvoice();
    await copies.recordFailure(id, "zoho_books_x", T0);
    await expect(
      worker.execute(
        sql`update accounting_document_copy_attempt set document_id = ${randomUUID()} where document_id = ${id}`,
      ),
    ).rejects.toThrow();
    await expect(
      worker.execute(sql`delete from accounting_document_copy_attempt where document_id = ${id}`),
    ).rejects.toThrow();
  });
});
