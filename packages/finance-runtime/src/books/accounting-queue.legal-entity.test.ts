import {
  type DocumentRecord,
  type LegalEntity,
  type Result,
  buildInvoice,
  laxReference,
  ok,
  refuse,
  requeue,
} from "@auction/accounting-domain";
import type {
  AccountingQueueQuery,
  DocumentTransition,
  IAccountingDocumentBrowser,
  IAccountingDocumentTransitions,
  StoredAccountingDocument,
  TransitionCode,
} from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import { AccountingQueueService } from "./accounting-queue.service.js";
import { type StaffSurface, SurfaceLegalEntityAccessPolicy } from "./legal-entity-access.policy.js";

function must<T>(result: Result<T, string>): T {
  if (!result.ok) throw new Error(result.refusal.message);
  return result.value;
}

function failedDocument(
  product: "bid" | "shop",
  id: string,
  legalEntity: StoredAccountingDocument["legalEntity"],
): StoredAccountingDocument {
  const built = must(
    buildInvoice({
      product,
      sourceId: id,
      contactReference: must(laxReference(product, "contact", id)),
      issuedOn: "2026-11-01",
      dueOn: "2026-11-15",
      lines: [
        {
          description: "Lot 1",
          quantity: 1,
          unitNetPence: 10_000,
          treatment: "standard",
          role: "goods",
        },
      ],
    }),
  );
  return {
    id: `00000000-0000-4000-8000-00000000000${id}`,
    product,
    legalEntity,
    kind: "invoice",
    reference: built.reference,
    sourceEventRef: `evt-${id}`,
    document: built,
    totals: built.totals,
    provider: "books",
    target: { provider: "books", mode: "dry_run" },
    record: {
      kind: "invoice",
      reference: built.reference,
      attempts: 1,
      status: "failed",
      reason: "zoho_books_mapping_no_tax_id",
    } as DocumentRecord,
    lastErrorClass: null,
    createdAt: new Date("2026-11-10T09:00:00Z"),
    updatedAt: new Date("2026-11-11T09:00:00Z"),
  };
}

const AUCTION = failedDocument("bid", "1", "london_auction_xchange");
const ART = failedDocument("shop", "2", "london_art_exchange");

/** Both companies' documents behind one reader, filtered the way the real one filters. */
class BothCompanies implements IAccountingDocumentBrowser, IAccountingDocumentTransitions {
  queries: AccountingQueueQuery[] = [];
  applied: string[] = [];
  private readonly all = [AUCTION, ART];

  async list(query: AccountingQueueQuery) {
    this.queries.push(query);
    const inScope = this.all.filter(
      (d) => query.legalEntities === null || query.legalEntities.includes(d.legalEntity),
    );
    const documents = inScope.filter((d) => !query.reference || d.reference === query.reference);
    return {
      documents,
      unreadable: [],
      total: documents.length,
      counts: { needs_person: 0, failed: inScope.length, waiting: 0, issued: 0 },
      issuedToday: 0,
      lastSent: null,
    };
  }

  /** Unreadable rows: found by id, but parsing them fails (as the real reader's would). */
  unparseable = new Set<string>();

  /** Filters by company first, then parses, like the real reader's `WHERE id = ? AND legal_entity IN (...)`. */
  async findById(id: string, legalEntities: readonly LegalEntity[] | null) {
    const row = this.all.find(
      (d) => d.id === id && (legalEntities === null || legalEntities.includes(d.legalEntity)),
    );
    if (!row) return ok(null);
    if (this.unparseable.has(id)) return refuse("bad_stored_document", "row cannot be parsed");
    return ok(row);
  }

  async awaitedOf() {
    return new Map();
  }

  async apply(
    id: string,
    transition: DocumentTransition,
  ): Promise<Result<StoredAccountingDocument, TransitionCode>> {
    this.applied.push(`${transition.action}:${id}`);
    const found = this.all.find((d) => d.id === id);
    if (!found) return refuse("not_found", "no such document");
    const next = requeue(found.record);
    if (!next.ok) return next;
    return ok({ ...found, record: next.value });
  }
}

function serve(surface: StaffSurface) {
  const store = new BothCompanies();
  const audits: unknown[] = [];
  const partFundedCalls: number[] = [];
  const service = new AccountingQueueService({
    access: new SurfaceLegalEntityAccessPolicy(),
    surface,
    browser: store,
    partFunded: {
      list: async (limit) => {
        partFundedCalls.push(limit);
        return [];
      },
    },
    transitions: store,
    audit: {
      retryRequested: async (input) => void audits.push(input),
      bookTodayRequested: async (input) => void audits.push(input),
      releaseRequested: async (input) => void audits.push(input),
    },
    booksLink: () => null,
    facts: {
      invoiceRaised: async () => ({ status: "skip", reason: "unused" }),
      paymentCaptured: async () => ({ status: "skip", reason: "unused" }),
      paymentRefunded: async () => ({ status: "skip", reason: "unused" }),
      paymentGroupSettled: async () => ({ status: "skip", reason: "unused" }),
      deliveryGroupOf: async () => null,
    },
    lookup: { findByReference: async () => ok(null) },
    releaseBasis: { read: async () => null },
  });
  return { store, audits, partFundedCalls, service };
}

const page = { tab: "failed" as const, reference: null, limit: 50, offset: 0, canAct: true };

/** What each surface may see, and the one it may not: both directions. */
const CASES = [
  { surface: "bid_admin", own: AUCTION, other: ART },
  { surface: "lax_admin", own: ART, other: AUCTION },
] as const;

describe.each(CASES)("AccountingQueueService on $surface", ({ surface, own, other }) => {
  it("lists its own company's documents and counts, never the other company's", async () => {
    const { store, service } = serve(surface);
    const listed = await service.list(page);
    expect(store.queries.map((q) => q.legalEntities)).toEqual([[own.legalEntity]]);
    expect(listed.rows.map((r) => r.id)).toEqual([own.id]);
    expect(listed.counts.failed).toBe(1);
    expect(listed).not.toHaveProperty("organisation");
  });

  it("finds nothing when the other company's reference is searched", async () => {
    const { service } = serve(surface);
    const listed = await service.list({ ...page, reference: other.reference });
    expect(listed.rows).toEqual([]);
    expect(listed.total).toBe(0);
  });

  it("answers not found for the other company's document on Try again, and changes nothing", async () => {
    const { store, audits, service } = serve(surface);
    expect(await service.tryAgain({ documentId: other.id, actorUserId: "staff-1" })).toMatchObject({
      ok: false,
      refusal: "not_found",
    });
    expect(store.applied).toEqual([]);
    expect(audits).toEqual([]);
  });

  it("answers not found for the other company's document on Release, and changes nothing", async () => {
    const { store, audits, service } = serve(surface);
    expect(await service.release({ documentId: other.id, actorUserId: "staff-1" })).toMatchObject({
      ok: false,
      refusal: "not_found",
    });
    expect(store.applied).toEqual([]);
    expect(audits).toEqual([]);
  });

  it("answers the other company's document exactly as it answers one that does not exist", async () => {
    const { service } = serve(surface);
    const missing = "00000000-0000-4000-8000-000000000999";
    expect(await service.tryAgain({ documentId: other.id, actorUserId: "staff-1" })).toEqual(
      await service.tryAgain({ documentId: missing, actorUserId: "staff-1" }),
    );
    expect(await service.release({ documentId: other.id, actorUserId: "staff-1" })).toEqual(
      await service.release({ documentId: missing, actorUserId: "staff-1" }),
    );
  });

  it("answers not found, not unreadable, for the other company's document whose row cannot be parsed", async () => {
    const { store, service } = serve(surface);
    store.unparseable.add(other.id);
    expect(await service.tryAgain({ documentId: other.id, actorUserId: "staff-1" })).toEqual(
      await service.tryAgain({
        documentId: "00000000-0000-4000-8000-000000000999",
        actorUserId: "staff-1",
      }),
    );
    expect(await service.tryAgain({ documentId: other.id, actorUserId: "staff-1" })).toMatchObject({
      ok: false,
      refusal: "not_found",
    });
    expect(await service.release({ documentId: other.id, actorUserId: "staff-1" })).toMatchObject({
      ok: false,
      refusal: "not_found",
    });
  });

  it("still says unreadable for its own company's document whose row cannot be parsed", async () => {
    const { store, service } = serve(surface);
    store.unparseable.add(own.id);
    expect(await service.tryAgain({ documentId: own.id, actorUserId: "staff-1" })).toMatchObject({
      ok: false,
      refusal: "unreadable",
    });
  });

  it("still tries its own company's document again", async () => {
    const { store, audits, service } = serve(surface);
    expect(await service.tryAgain({ documentId: own.id, actorUserId: "staff-1" })).toMatchObject({
      ok: true,
      value: { outcome: "requeued" },
    });
    expect(store.applied).toEqual([`requeue:${own.id}`]);
    expect(audits).toHaveLength(1);
  });
});

describe("AccountingQueueService bank transfers", () => {
  it("are read for Bid admin only: they belong to London Auction Xchange's books", async () => {
    const bid = serve("bid_admin");
    await bid.service.list(page);
    expect(bid.partFundedCalls).toHaveLength(1);
    const lax = serve("lax_admin");
    await lax.service.list(page);
    expect(lax.partFundedCalls).toEqual([]);
  });
});
