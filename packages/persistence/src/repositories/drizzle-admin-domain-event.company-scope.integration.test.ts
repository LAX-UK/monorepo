import { randomUUID } from "node:crypto";
import { laxReference } from "@auction/accounting-domain";
import { createDb } from "@auction/db";
import { accountingDocument, bidIdentityDirectory, domainEvent, user } from "@auction/db/schema";
import { AUDIT_LOG_VIEW_PREFIXES, type AccountingOrganisation } from "@auction/types";
import { describe, expect, it } from "vitest";
import { DrizzleAdminDomainEventReader } from "./drizzle-admin-domain-event.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const BID: readonly AccountingOrganisation[] = ["london_auction_xchange"];

function reference(product: "bid" | "shop"): string {
  const built = laxReference(product, "invoice", randomUUID().replaceAll("-", "").slice(0, 16));
  if (!built.ok) throw new Error(built.refusal.message);
  return built.value;
}

/** Bid admin reads its own company's events and the shared ones, never London Art Exchange's. */
describe.skipIf(!HAS_DB)("domain events by company (integration)", () => {
  async function inRollback(run: (ctx: Awaited<ReturnType<typeof seed>>) => Promise<void>) {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    try {
      await db.transaction(async (tx) => {
        await run(await seed(tx as never));
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }

  async function seed(tx: ReturnType<typeof createDb>) {
    const run = randomUUID().slice(0, 8);
    const aggregateType = `company_test_${run}`;

    async function document(
      product: "bid" | "shop",
      legalEntity: AccountingOrganisation,
    ): Promise<string> {
      const [row] = await tx
        .insert(accountingDocument)
        .values({
          product,
          legalEntity,
          kind: "invoice",
          laxReference: reference(product),
          sourceEventRef: `evt-${product}-${run}`,
          payload: {},
          netPence: 100,
          vatPence: 20,
          grossPence: 120,
        })
        .returning({ id: accountingDocument.id });
      return (row as { id: string }).id;
    }

    async function event(
      name: string,
      eventType: string,
      overrides: {
        aggregateId?: string;
        payload?: Record<string, unknown>;
        actorUserId?: string;
      } = {},
    ) {
      const [row] = await tx
        .insert(domainEvent)
        .values({
          aggregateType,
          aggregateId: overrides.aggregateId ?? `${aggregateType}-${name}`,
          eventType,
          payload: overrides.payload ?? {},
          producer: "integration-test",
          ...(overrides.actorUserId ? { actorUserId: overrides.actorUserId } : {}),
        })
        .returning({ id: domainEvent.id });
      return [name, (row as { id: number }).id] as const;
    }

    async function actor(name: string): Promise<string> {
      const subjectId = `${name}-${run}`;
      const email = `${name}-${run}@example.test`;
      await tx
        .insert(user)
        .values({ id: subjectId, name, email, createdAt: new Date(), updatedAt: new Date() });
      await tx.insert(bidIdentityDirectory).values({
        subjectId,
        name: `${name} ${run}`,
        email,
        identityCreatedAt: new Date(),
      });
      return subjectId;
    }

    const bidActor = await actor("bid-actor");
    const shopActor = await actor("shop-actor");

    const bidDocument = await document("bid", "london_auction_xchange");
    const artDocument = await document("shop", "london_art_exchange");
    const bidBooks = `books-bid-${run}`;
    const artBooks = `books-art-${run}`;
    const movedBooks = `books-moved-${run}`;

    // An organisation reconnected to the other company: an older row follows the latest connect.
    const movedFrom = await event("movedArt", "books_connection.connected", {
      aggregateId: movedBooks,
      payload: { legalEntity: "london_art_exchange" },
    });

    const visible = [
      await event("payment", "payment.refunded", { actorUserId: bidActor }),
      await event("account", "user.registered"),
      await event("bidDocument", "accounting_document.retry_requested", {
        aggregateId: bidDocument,
      }),
      await event("bidBooks", "books_connection.connected", {
        aggregateId: bidBooks,
        payload: { legalEntity: "london_auction_xchange" },
      }),
      await event("bidBooksOff", "books_connection.disconnected", { aggregateId: bidBooks }),
      await event("movedBid", "books_connection.connected", {
        aggregateId: movedBooks,
        payload: { legalEntity: "london_auction_xchange" },
      }),
      await event("movedOff", "books_connection.disconnected", { aggregateId: movedBooks }),
      // The disconnect's own company wins over the connect event's.
      await event("ownOff", "books_connection.disconnected", {
        aggregateId: artBooks,
        payload: { legalEntity: "london_auction_xchange" },
      }),
      // No company recorded anywhere: nothing says it is the other company's.
      await event("unknownOff", "books_connection.disconnected"),
    ];
    const hidden = [
      movedFrom,
      await event("shopPaid", "shop.order.paid", { actorUserId: shopActor }),
      await event("shopRefund", "shop.refund.completed"),
      await event("shopArtwork", "shop.artwork.updated"),
      await event("alert", "alert.subscription.confirmed"),
      await event("artDocument", "accounting_document.retry_requested", {
        aggregateId: artDocument,
      }),
      await event("artBooks", "books_connection.connected", {
        aggregateId: artBooks,
        payload: { legalEntity: "london_art_exchange" },
      }),
      await event("artBooksOff", "books_connection.disconnected", { aggregateId: artBooks }),
      await event("artOwnOff", "books_connection.disconnected", {
        payload: { legalEntity: "london_art_exchange" },
      }),
    ];

    return {
      reader: new DrizzleAdminDomainEventReader(tx, BID),
      aggregateType,
      run,
      bidActor,
      visibleIds: visible.map(([, id]) => id).sort((a, b) => a - b),
      hiddenAggregateId: `${aggregateType}-shopPaid`,
      hiddenIds: new Set(hidden.map(([, id]) => id)),
    };
  }

  const ascending = (rows: { id: number }[]) => rows.map((row) => row.id).sort((a, b) => a - b);

  it("leaves the other company's events out of the audit log and its total", async () => {
    await inRollback(async ({ reader, aggregateType, visibleIds }) => {
      const result = await reader.searchAuditLog({ limit: 50, offset: 0, aggregateType });
      expect(ascending(result.rows)).toEqual(visibleIds);
      expect(result.total).toBe(visibleIds.length);
    });
  });

  it("stays scoped under a text search", async () => {
    await inRollback(async ({ reader, aggregateType, run, visibleIds, hiddenIds }) => {
      for (const q of [run, "accounting_document", "books_connection"]) {
        const result = await reader.searchAuditLog({ limit: 50, offset: 0, aggregateType, q });
        expect(result.rows.filter((row) => hiddenIds.has(row.id))).toEqual([]);
        expect(result.total).toBe(result.rows.length);
        expect(result.rows.length).toBeGreaterThan(0);
        expect(visibleIds).toEqual(expect.arrayContaining(ascending(result.rows)));
      }
    });
  });

  it("keeps them out when a filter asks for them", async () => {
    await inRollback(async ({ reader, aggregateType, hiddenIds }) => {
      const byType = await reader.searchAuditLog({
        limit: 50,
        offset: 0,
        aggregateType,
        eventTypes: ["shop.order.paid"],
      });
      expect(byType.total).toBe(0);
      const finance = await reader.searchAuditLog({
        limit: 50,
        offset: 0,
        aggregateType,
        eventTypePrefixes: [...AUDIT_LOG_VIEW_PREFIXES.finance, "shop."],
      });
      expect(finance.rows.filter((row) => hiddenIds.has(row.id))).toEqual([]);
    });
  });

  it("leaves them out of the event feed, one record's history and the export count", async () => {
    await inRollback(async ({ reader, aggregateType, hiddenAggregateId, hiddenIds }) => {
      const feed = await reader.listRedacted({ limit: 100, includePii: true });
      expect(feed.filter((row) => hiddenIds.has(row.id))).toEqual([]);
      const byPrefix = await reader.listRedacted({
        limit: 100,
        eventTypePrefix: "shop.",
        includePii: true,
      });
      expect(byPrefix).toEqual([]);
      const record = { aggregateType, aggregateId: hiddenAggregateId };
      expect(await reader.listRedacted({ ...record, limit: 10, includePii: true })).toEqual([]);
      expect(await reader.countForExport(record)).toBe(0);
    });
  });

  it("offers only people with an event the viewer may read", async () => {
    await inRollback(async ({ reader, run, bidActor }) => {
      const actors = await reader.searchAuditActors({ q: run, limit: 10, staffOnly: false });
      expect(actors.map((person) => person.userId)).toEqual([bidActor]);
    });
  });
});
