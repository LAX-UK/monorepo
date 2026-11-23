/**
 * Adversarial review tests for PR #1628 (scratch: not part of the PR branch).
 * Uses the REAL Zoho status reader (`zohoStatusReaders`), the REAL `CallBudgetShare` and the
 * REAL `InMemoryCallBudget`, with a fake HTTP api that only counts calls per organisation.
 */
import {
  type AccountingDocument,
  type BidPaymentFacts,
  type BooksStatusDecision,
  type BooksStatusSnapshot,
  NO_LAX_PAYMENTS,
  fairAccountTurns,
  projectBidPaymentCaptured,
} from "@auction/accounting-domain";
import { type Product, ok } from "@auction/accounting-domain";
import {
  type CallBudget,
  InMemoryCallBudget,
  TRANSIENT_REJECTION_PREFIXES,
  zohoStatusReaders,
} from "@auction/accounting-zoho-books";
import {
  BID_ORG_ID,
  InMemoryAccounting,
  SHOP_ORG_ID,
  testOrgConfigs,
} from "@auction/accounting-zoho-books/testing";
import type {
  BooksStatusDue,
  BooksStatusDueList,
  BooksStatusRunOutcome,
  IAccountingBooksStatusStore,
  IStripeBooksLedger,
  StoredAccountingDocument,
  StripeAccountState,
  StripeBalanceOutcome,
  StripeBalanceRow,
  StripeChargeRefs,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { FakeStripeBalance, stripeTxn } from "../../testing/fake-stripe-balance.js";
import { InMemoryAccountingStore } from "../../testing/in-memory-accounting-store.js";
import { AccountingSender } from "./accounting-sender.service.js";
import { AccountingStatusCheck } from "./accounting-status-check.service.js";
import { StripeBooksSync } from "./stripe-books-sync.service.js";

const BID = "london_auction_xchange" as const;
const ART = "london_art_exchange" as const;

describe("fairAccountTurns edge cases", () => {
  it("weaves three or more queues round-robin, keeping each queue's own order", () => {
    const out = fairAccountTurns([
      { entity: BID, items: ["a1", "a2", "a3"] },
      { entity: ART, items: ["b1"] },
      { entity: BID, items: ["c1", "c2"] },
    ]);
    expect(out.map((o) => o.item)).toEqual(["a1", "b1", "c1", "a2", "c2", "a3"]);
  });
  it("no queues, or only empty ones, is an empty order", () => {
    expect(fairAccountTurns([])).toEqual([]);
    expect(fairAccountTurns([{ entity: BID, items: [] }])).toEqual([]);
  });
  it("lopsided 10k vs 1: the small queue's item is second, nothing lost, nothing duplicated", () => {
    const big = Array.from({ length: 10_000 }, (_, i) => `a${i}`);
    const out = fairAccountTurns([
      { entity: BID, items: big },
      { entity: ART, items: ["b0"] },
    ]);
    expect(out).toHaveLength(10_001);
    expect(out[1]).toEqual({ entity: ART, item: "b0" });
    expect(new Set(out.map((o) => o.item)).size).toBe(10_001);
  });
  it("a duplicated entity keeps two separate rotations (caller must not rely on entity uniqueness)", () => {
    const out = fairAccountTurns([
      { entity: BID, items: ["x"] },
      { entity: BID, items: ["x"] },
    ]);
    expect(out).toHaveLength(2);
  });
  it("undefined items are dropped (sparse-array quirk of `!== undefined`)", () => {
    const out = fairAccountTurns<string | undefined>([{ entity: BID, items: [undefined, "z"] }]);
    expect(out.map((o) => o.item)).toEqual(["z"]);
  });
});

// ---------- status check against real budget classes ----------

const paid: BidPaymentFacts = {
  paymentId: "0b6a7c1e-3333-4a5b-8c9d-000000000003",
  amountPence: 154_320,
  currency: "GBP",
  capturedOn: "2031-03-02",
  invoice: {
    invoiceId: "0b6a7c1e-1111-4a5b-8c9d-000000000001",
    buyer: {
      legalEntityId: "0b6a7c1e-2222-4a5b-8c9d-000000000002",
      name: "Ada Collector",
      email: "ada@example.com",
    },
    raisedOn: "2031-03-01",
    dueOn: "2031-03-15",
    lines: [
      { kind: "hammer", label: "Hammer price", amountPence: 123_456 },
      { kind: "buyers_premium", label: "Buyer's premium (25%)", amountPence: 30_864 },
    ],
  },
};
const log = { info: vi.fn(), warn: vi.fn() };

async function template(): Promise<StoredAccountingDocument> {
  const documents = new InMemoryAccountingStore();
  documents.setBooks("dry_run");
  const fake = new InMemoryAccounting();
  const projected = projectBidPaymentCaptured(paid);
  if (!projected.ok) throw new Error(projected.refusal.message);
  for (const document of projected.value.documents as readonly AccountingDocument[]) {
    const r = await documents.register({ document, sourceEventRef: "domain_event:1" });
    if (!r.ok) throw new Error(r.refusal.message);
  }
  let n = 0;
  const sender = new AccountingSender({
    workQueue: documents,
    dueWork: documents,
    transitions: documents,
    settings: documents,
    portsByMode: {
      dry_run: { ...fake, destination: { destinationFor: () => ({ kind: "none" }) } },
    },
    destinations: { test_org: { bid: BID_ORG_ID, shop: SHOP_ORG_ID } },
    transientErrorPrefixes: TRANSIENT_REJECTION_PREFIXES,
    newLeaseToken: () => `lease-${++n}`,
    log,
  });
  for (let i = 0; i < 6; i++) await sender.tick();
  const inv = documents.documents().find((d) => d.kind === "invoice");
  if (!inv || inv.record.status !== "issued") throw new Error("no invoice");
  return inv;
}

/** A document of the given company: product AND legalEntity AND payload product agree. */
function docOf(
  t: StoredAccountingDocument,
  entity: typeof BID | typeof ART,
  i: number,
): BooksStatusDue {
  if (t.record.status !== "issued") throw new Error("x");
  const product = entity === BID ? "bid" : "shop";
  const stored = {
    ...t,
    id: `${entity}-${i}`,
    product,
    legalEntity: entity,
    document: { ...t.document, product, entity },
    record: { ...t.record, issued: { ...t.record.issued, providerId: String(1000 + i) } },
  } as StoredAccountingDocument;
  return { stored, previous: null, checkedAt: null };
}

class Store implements IAccountingBooksStatusStore {
  readonly listed: (string | undefined)[] = [];
  readonly recorded: string[] = [];
  readonly snapshots = new Map<string, BooksStatusSnapshot>();
  outcome?: BooksStatusRunOutcome;
  constructor(private readonly q: Map<string, BooksStatusDue[]>) {}
  async listDue(
    _m: unknown,
    _s: Date,
    limit: number,
    entity?: string,
  ): Promise<BooksStatusDueList> {
    this.listed.push(entity);
    const all = entity ? (this.q.get(entity) ?? []) : [...this.q.values()].flat();
    return { documents: all.slice(0, limit), unreadable: [] };
  }
  async findDue() {
    return null;
  }
  async laxPaymentsFor() {
    return NO_LAX_PAYMENTS;
  }
  async lockForRecord(_tx: unknown, id: string) {
    return this.snapshots.get(id) ?? null;
  }
  async record(_tx: unknown, id: string, d: BooksStatusDecision) {
    this.recorded.push(id);
    this.snapshots.set(id, d.snapshot);
  }
  async requestRecheck() {
    return [];
  }
  async startRun() {
    return "run-1";
  }
  async finishRun(_id: string, outcome: BooksStatusRunOutcome) {
    this.outcome = outcome;
  }
  async lastFinishedRunAt() {
    return null;
  }
  async firstStartedRunAt() {
    return null;
  }
}

/** A day budget per org that the test can pre-spend, counting real HTTP calls per org. */
function harness(opts: {
  bid: number;
  art: number;
  maxCalls: number;
  keepFree: number;
  dailyLimit: number;
  preSpent?: Partial<Record<string, number>>;
}) {
  const clock = { now: () => Date.parse("2031-03-10T02:15:00Z") };
  const day = new InMemoryCallBudget(clock as never, opts.dailyLimit);
  const httpCalls = new Map<string, number>();
  const sharedConsumes = new Map<string, number>();
  const counted: CallBudget = {
    consume: async (org) => {
      sharedConsumes.set(org, (sharedConsumes.get(org) ?? 0) + 1);
      return day.consume(org);
    },
  };
  const api = {
    get: async (org: string, _p: string, _q: unknown, o: { budget: CallBudget }) => {
      const d = await o.budget.consume(org);
      if (!d.allowed) return { ok: false, error: { kind: "budget_exhausted", reason: "x" } };
      httpCalls.set(org, (httpCalls.get(org) ?? 0) + 1);
      return { ok: false, error: { kind: "not_found", reason: "x" } };
    },
  };
  return {
    clock,
    day,
    httpCalls,
    sharedConsumes,
    readers: zohoStatusReaders(api as never, testOrgConfigs(), counted),
  };
}

async function nightly(opts: Parameters<typeof harness>[0]) {
  const t = await template();
  const q = new Map<string, BooksStatusDue[]>([
    [BID, Array.from({ length: opts.bid }, (_, i) => docOf(t, BID, i))],
    [ART, Array.from({ length: opts.art }, (_, i) => docOf(t, ART, i))],
  ]);
  const h = harness(opts);
  for (const [org, n] of Object.entries(opts.preSpent ?? {})) {
    for (let i = 0; i < (n ?? 0); i++) await h.day.consume(org);
  }
  const store = new Store(q);
  const check = new AccountingStatusCheck({
    store,
    statusesByMode: { dry_run: h.readers },
    organisationIds: { london_auction_xchange: BID_ORG_ID, london_art_exchange: SHOP_ORG_ID },
    tasks: { open: async () => {} },
    alerts: { raise: vi.fn() },
    transactions: { runInTransaction: async (fn) => fn({} as never) },
    log,
    now: () => new Date("2031-03-10T02:15:00Z"),
    allowance: { maxCalls: opts.maxCalls, keepFree: opts.keepFree },
  });
  const result = await check.runNightly();
  return { result, store, h };
}

describe("nightly check with the real Zoho reader and budget share", () => {
  it("10k backlog on Bid, 3 on Art: per-org HTTP calls never exceed maxCalls; Art read in full", async () => {
    const { result, store, h } = await nightly({
      bid: 10_000,
      art: 3,
      maxCalls: 300,
      keepFree: 400,
      dailyLimit: 1000,
    });
    expect(h.httpCalls.get(BID_ORG_ID)).toBe(300);
    expect(h.httpCalls.get(SHOP_ORG_ID)).toBe(3);
    expect(store.recorded.filter((id) => id.startsWith(ART))).toHaveLength(3);
    expect(result.outcome).toBe("budget_spent");
    // listDue called once per entity, never unfiltered.
    expect(store.listed.sort()).toEqual([ART, BID].sort());
  });

  it("Bid's DAY budget exhausted mid-run (keepFree reached): Art still gets its full share", async () => {
    // Bid org already used 590 of 1000 today: only 10 calls before keepFree 400 bites.
    const { store, h } = await nightly({
      bid: 500,
      art: 500,
      maxCalls: 300,
      keepFree: 400,
      dailyLimit: 1000,
      preSpent: { [BID_ORG_ID]: 590 },
    });
    expect(h.httpCalls.get(BID_ORG_ID)).toBe(10);
    // The refused call is counted on the shared day budget once (documented "counted, never sent"),
    // and after that Bid is never asked again.
    expect(h.sharedConsumes.get(BID_ORG_ID)).toBe(11);
    expect(h.httpCalls.get(SHOP_ORG_ID)).toBe(300);
    expect(store.recorded.filter((id) => id.startsWith(ART))).toHaveLength(300);
  });

  it("the TOTAL calls per run rose from maxCalls to maxCalls x accounts (300 -> 600)", async () => {
    const { h } = await nightly({
      bid: 1000,
      art: 1000,
      maxCalls: 300,
      keepFree: 400,
      dailyLimit: 1000,
    });
    const total = [...h.httpCalls.values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(600);
    // ...but each org's day keeps >= keepFree free.
    for (const org of [BID_ORG_ID, SHOP_ORG_ID])
      expect(1000 - (h.sharedConsumes.get(org) ?? 0)).toBeGreaterThanOrEqual(400);
  });

  it("an empty account and an all-empty night complete cleanly", async () => {
    const a = await nightly({ bid: 0, art: 0, maxCalls: 5, keepFree: 0, dailyLimit: 1000 });
    expect(a.result.outcome).toBe("completed");
    const b = await nightly({ bid: 0, art: 4, maxCalls: 5, keepFree: 0, dailyLimit: 1000 });
    expect(b.result.outcome).toBe("completed");
    expect(b.h.httpCalls.get(SHOP_ORG_ID)).toBe(4);
  });

  it("exactly maxCalls due (listed maxCalls+1 absent) reports completed, not budget_spent", async () => {
    const { result } = await nightly({
      bid: 5,
      art: 5,
      maxCalls: 5,
      keepFree: 0,
      dailyLimit: 1000,
    });
    expect(result.outcome).toBe("completed");
  });
});

// ---------- Stripe sync ----------

const NOON = Date.UTC(2031, 10, 13, 12) / 1000;
const NOW = new Date(Date.UTC(2031, 10, 14, 5, 30));

class Ledger implements IStripeBooksLedger {
  readonly recorded = new Map<string, { row: StripeBalanceRow; outcome: StripeBalanceOutcome }>();
  readonly cursors = new Map<string, Date>();
  constructor(
    private readonly rows: readonly StripeAccountState[],
    private readonly charges: ReadonlyMap<string, readonly Product[]>,
  ) {}
  async accounts() {
    return this.rows.map((r) => ({
      ...r,
      readThrough: this.cursors.get(r.stripeAccountId) ?? null,
    }));
  }
  async productsForCharge(refs: StripeChargeRefs) {
    return this.charges.get(refs.paymentIntentId ?? "") ?? [];
  }
  async record(row: StripeBalanceRow, outcome: StripeBalanceOutcome) {
    if (this.recorded.has(row.id)) return "already_recorded" as const;
    this.recorded.set(row.id, { row, outcome });
    return "recorded" as const;
  }
  async advanceCursor(id: string, at: Date) {
    const prev = this.cursors.get(id);
    if (!prev || at > prev) this.cursors.set(id, at);
  }
}
const acct = (id: string, product: Product): StripeAccountState => ({
  stripeAccountId: id,
  product,
  readThrough: null,
  opening: { balancePence: 0, on: "2031-11-13" },
});
const charge = (id: string, pi: string, created: number) =>
  stripeTxn({
    id: `txn_${id}`,
    fee: 150,
    created,
    source: { id: `ch_${id}`, chargeId: `ch_${id}`, paymentIntentId: pi },
  });
const aimedAll = {
  bid: { xero: "off", books: "dry_run" },
  shop: { xero: "off", books: "dry_run" },
  lax_art: { xero: "off", books: "dry_run" },
} as const;
function sync(ledger: Ledger, readers: FakeStripeBalance[], max: number) {
  const info = vi.fn();
  const s = new StripeBooksSync({
    ledger,
    settings: { read: async () => ok(aimedAll) } as never,
    readers,
    now: () => NOW,
    log: { info, warn: vi.fn(), error: vi.fn() },
    windowMs: 3_600_000,
    maxBookedPerRun: max,
  });
  return { s, info };
}

describe("Stripe per-entity cap", () => {
  it("shop-first ordering (PR test claims order-independence but only tests bid-first)", async () => {
    const ledger = new Ledger(
      [acct("acct_bid", "bid"), acct("acct_shop", "shop")],
      new Map([
        ["pi_b", ["bid"]],
        ["pi_s", ["shop"]],
      ]),
    );
    const bid = new FakeStripeBalance("acct_bid");
    const shop = new FakeStripeBalance("acct_shop");
    for (let n = 0; n < 3; n++) bid.add(charge(`b${n}`, "pi_b", NOON + n * 3600));
    for (let n = 0; n < 20; n++) shop.add(charge(`s${n}`, "pi_s", NOON + n * 3600));
    const { s } = sync(ledger, [shop, bid], 4);
    const sum = await s.run();
    expect(sum.booked).toBe(7);
    expect(sum.accountsAtCap).toBe(1);
  });

  it("two Stripe keys of ONE company (shop + lax_art): the second key is starved while the first has a backlog, and accountsAtCap undercounts it", async () => {
    const ledger = new Ledger(
      [acct("acct_shop", "shop"), acct("acct_art", "lax_art")],
      new Map([
        ["pi_s", ["shop"]],
        ["pi_a", ["lax_art"]],
      ]),
    );
    const shop = new FakeStripeBalance("acct_shop");
    const art = new FakeStripeBalance("acct_art");
    // shop backlog exactly fills cap in whole windows so `from` reaches... not upper: plenty left.
    for (let n = 0; n < 17; n++) shop.add(charge(`s${n}`, "pi_s", NOON + n * 3600));
    for (let n = 0; n < 2; n++) art.add(charge(`a${n}`, "pi_a", NOON + n * 3600));
    const { s, info } = sync(ledger, [shop, art], 4);
    const first = await s.run();
    expect([...ledger.recorded.keys()].filter((k) => k.startsWith("txn_a"))).toHaveLength(0);
    // Only shop counted, the skipped lax_art key is logged but not counted in accountsAtCap.
    expect(first.accountsAtCap).toBe(1);
    expect(info.mock.calls.filter((c) => c[1] === "accounting_stripe_account_at_cap")).toHaveLength(
      2,
    );
    // Run repeatedly: lax_art waits until shop's backlog is fully through (same-company starvation).
    let runs = 1;
    while (
      [...ledger.recorded.keys()].filter((k) => k.startsWith("txn_a")).length === 0 &&
      runs < 10
    ) {
      await sync(ledger, [shop, art], 4).s.run();
      runs++;
    }
    expect(runs).toBeGreaterThan(3);
    // Never booked twice; cursors never past what was read.
  });

  it("when the cap trips mid-window the whole window is still booked (overshoot) and nothing is skipped or doubled across runs", async () => {
    const ledger = new Ledger([acct("acct_bid", "bid")], new Map([["pi_b", ["bid"]]]));
    const bid = new FakeStripeBalance("acct_bid");
    // 6 charges in the same hour window, then 6 more an hour later.
    for (let n = 0; n < 6; n++) bid.add(charge(`w1x${n}`, "pi_b", NOON + n));
    for (let n = 0; n < 6; n++) bid.add(charge(`w2x${n}`, "pi_b", NOON + 3600 + n));
    const r1 = await sync(ledger, [bid], 2).s.run();
    expect(r1.booked).toBe(6); // cap 2, but the window is atomic
    expect(r1.accountsAtCap).toBe(1);
    const r2 = await sync(ledger, [bid], 2).s.run();
    expect(r2.booked).toBe(6);
    expect(r2.alreadyRecorded).toBe(0);
    await sync(ledger, [bid], 100).s.run();
    expect(ledger.recorded.size).toBe(12);
  });

  it("two overlapping runs book nothing twice (ledger keyed by Stripe id)", async () => {
    const ledger = new Ledger(
      [acct("acct_bid", "bid"), acct("acct_shop", "shop")],
      new Map([
        ["pi_b", ["bid"]],
        ["pi_s", ["shop"]],
      ]),
    );
    const bid = new FakeStripeBalance("acct_bid");
    const shop = new FakeStripeBalance("acct_shop");
    for (let n = 0; n < 10; n++) bid.add(charge(`b${n}`, "pi_b", NOON + n * 3600));
    for (let n = 0; n < 10; n++) shop.add(charge(`s${n}`, "pi_s", NOON + n * 3600));
    const [a, b] = await Promise.all([
      sync(ledger, [bid, shop], 3).s.run(),
      sync(ledger, [shop, bid], 3).s.run(),
    ]);
    const bookedTotal = [...ledger.recorded.values()].filter(
      (r) => r.outcome.outcome === "booked",
    ).length;
    expect(a.booked + b.booked).toBe(bookedTotal);
    // Per-run cap is per run: two overlapping runs can book up to 2x the cap per entity.
    expect(bookedTotal).toBeLessThanOrEqual(12);
  });
});
