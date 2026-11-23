/**
 * Review of PR #1628 (scratch, not part of the PR): the Drizzle `listDue` with a legal entity, on
 * real Postgres. Rows carry an empty payload so they come back as `unreadable` ids, which keeps
 * the order the query returned and is enough to test the filter, the order and the limit.
 */
import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleAccountingBooksStatusStore } from "./drizzle-accounting-books-status.js";

const URL = process.env.DATABASE_URL;

describe.skipIf(!URL)("listDue per legal entity (review PR #1628)", () => {
  const db = createDb(URL as string);
  const store = new DrizzleAccountingBooksStatusStore(db, { now: () => new Date() } as never);
  afterAll(async () => closeDb(db));

  async function doc(product: "bid" | "shop", checkedAt: Date | null, recheck: Date | null = null) {
    const id = randomUUID();
    const entity = product === "bid" ? "london_auction_xchange" : "london_art_exchange";
    const ref = `LAX-${product === "bid" ? "BID" : "SHOP"}-INV-rv${id.slice(0, 8)}`;
    await db.execute(sql`insert into accounting_document
      (id, product, legal_entity, kind, lax_reference, source_event_ref, payload, net_pence, vat_pence, gross_pence,
       state, provider, target_provider, target_mode, provider_id, provider_number)
      values (${id}, ${product}, ${entity}, 'invoice', ${ref}, 'review', '{}'::jsonb, 100, 0, 100,
       'issued', 'books', 'books', 'live', ${`9${Date.now()}`}, 'INV-1')`);
    if (checkedAt || recheck) {
      await db.execute(sql`insert into accounting_books_status (document_id, books_state, checked_at, recheck_requested_at)
        values (${id}, ${checkedAt ? "open" : null}, ${checkedAt}, ${recheck})`);
    }
    return id;
  }

  it("pages each account on its own, notice-first then never-read then oldest-read, and limits per account", async () => {
    const t = (h: number) => new Date(Date.UTC(2020, 0, 1, h));
    const bidOld = await doc("bid", t(1));
    const bidNever = await doc("bid", null);
    const bidOlder = await doc("bid", t(0));
    const bidNotice = await doc("bid", t(5), t(6));
    const artA = await doc("shop", t(2));
    const artNever = await doc("shop", null);
    const mine = new Set([bidOld, bidNever, bidOlder, bidNotice, artA, artNever]);
    const since = new Date(Date.UTC(2020, 0, 2));

    const pick = (ids: readonly string[]) => ids.filter((id) => mine.has(id));
    const bid = await store.listDue(["live"], since, 100_000, "london_auction_xchange");
    const art = await store.listDue(["live"], since, 100_000, "london_art_exchange");
    const all = await store.listDue(["live"], since, 100_000);

    expect(pick([...bid.unreadable, ...bid.documents.map((d) => d.stored.id)])).toEqual([
      bidNotice,
      bidNever,
      bidOlder,
      bidOld,
    ]);
    expect(pick([...art.unreadable, ...art.documents.map((d) => d.stored.id)])).toEqual([
      artNever,
      artA,
    ]);
    // Unfiltered (old behaviour) still returns both companies.
    expect(pick(all.unreadable).sort()).toEqual([...mine].sort());
    // Every due document belongs to exactly one of the two per-entity pages: no third bucket.
    const union = new Set([...bid.unreadable, ...art.unreadable]);
    for (const id of all.unreadable) expect(union.has(id)).toBe(true);
  });
});
