import {
  type ArtworkRegisterEntry,
  InventoryPeerRefusedError,
  type StockCodeSeries,
} from "@auction/artwork-register-contracts";
import type {
  IZohoCatalogueRecordLock,
  IZohoCatalogueSyncRecordLedger,
  IZohoCatalogueSyncReport,
  IZohoCatalogueSyncWatermark,
  ZohoCatalogueModule,
  ZohoCatalogueOutcome,
  ZohoCatalogueOutcomeInput,
  ZohoCatalogueRecordFacts,
  ZohoCatalogueRunEnd,
  ZohoCatalogueRunStart,
  ZohoCatalogueSeenRecord,
  ZohoCatalogueUnseenPage,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import { ZohoScopeHealth } from "../zoho-scope-health.js";
import {
  ARTIST_ZOHO_ID,
  MAIN_RUN_ID,
  ORIGINAL_ZOHO_ID,
  T0,
  original,
  printRun,
  registerEntry,
} from "./catalogue-fixtures.js";
import type { CatalogueLiveApply } from "./catalogue-live-apply.js";
import type { CatalogueOriginal, CataloguePrintRun } from "./catalogue-records.js";
import {
  zohoCatalogueFlagsOutOfOrderGauge,
  zohoCatalogueFullPassFailuresGauge,
  zohoCatalogueLastIncrementalGauge,
} from "./catalogue-sync-metrics.js";
import {
  CATALOGUE_WATERMARK_OVERLAP_MS,
  type CatalogueSyncDeps,
  DELETED_RUN_CHECK_LIMIT,
  FLAGS_OUT_OF_ORDER_HOLD_MS,
  FULL_PASS_ABANDONED_AFTER_MS,
  FULL_PASS_RETRY_BASE_MS,
  FULL_PASS_RETRY_MAX_MS,
  PRINT_PRODUCTS_SCOPE,
  ZohoCatalogueSyncService,
  fullPassBackoff,
} from "./catalogue-sync-service.js";
import { creditFloorOf } from "./credit-floor.js";
import { NO_SALES } from "./print-run-lax-facts.js";
import type { ZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

const NOW = new Date("2026-11-23T10:00:00.000Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

type LedgerRow = {
  assessedModifiedAt: Date | null;
  lastSeenAt: Date;
  goneAt: Date | null;
  facts: ZohoCatalogueRecordFacts;
};

const emptySummary = () => ({ create: 0, update: 0, unchanged: 0, hold: 0, skipped: 0, stale: 0 });

/** The report, watermarks and ledger kept in memory, as the Postgres store keeps them. */
class MemoryStore
  implements IZohoCatalogueSyncReport, IZohoCatalogueSyncWatermark, IZohoCatalogueSyncRecordLedger
{
  readonly ledgerRows = new Map<string, LedgerRow>();
  readonly outcomes = new Map<string, ZohoCatalogueOutcome>();
  readonly runs = new Map<string, ZohoCatalogueRunStart & Partial<ZohoCatalogueRunEnd>>();
  readonly marks = new Map<string, Date>();
  lastIncremental: Date | null = null;

  async get(module: ZohoCatalogueModule) {
    return this.marks.get(module) ?? null;
  }
  async advance(module: ZohoCatalogueModule, _mode: "dry_run", to: Date) {
    const now = this.marks.get(module);
    if (!now || to > now) this.marks.set(module, to);
  }
  async record(
    runId: string,
    mode: "dry_run",
    outcomes: readonly ZohoCatalogueOutcomeInput[],
    now: Date,
  ) {
    for (const o of outcomes) {
      this.outcomes.set(`${runId}|${o.module}|${o.zohoRecordId}`, {
        ...o,
        id: `${this.outcomes.size}`,
        runId,
        mode,
        recordedAt: now,
      });
    }
  }
  async summarise() {
    return { create: 0, update: 0, unchanged: 0, hold: 0, skipped: 0, stale: 0 };
  }
  async listForRun(runId: string) {
    return [...this.outcomes.values()].filter((o) => o.runId === runId);
  }
  async startRun(run: ZohoCatalogueRunStart) {
    this.runs.set(run.runId, run);
  }
  async finishRun(runId: string, end: ZohoCatalogueRunEnd) {
    this.runs.set(runId, { ...(this.runs.get(runId) as ZohoCatalogueRunStart), ...end });
  }
  async lastFinishedIncrementalAt() {
    return this.lastIncremental;
  }
  async lastFinishedFullPassDetail(mode: "dry_run" | "live") {
    const full = [...this.runs.values()].filter(
      (r) =>
        r.kind === "nightly" &&
        r.mode === mode &&
        (r as Partial<ZohoCatalogueRunEnd>).status === "finished",
    );
    const last = full.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime()).at(-1);
    return last ? ((last as Partial<ZohoCatalogueRunEnd>).detail ?? {}) : null;
  }
  async recentFullPasses(mode: "dry_run" | "live", limit: number, abandonedBefore: Date) {
    return [...this.runs.values()]
      .filter(
        (r) =>
          r.kind === "nightly" &&
          r.mode === mode &&
          (r.status !== undefined || r.startedAt < abandonedBefore),
      )
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      .slice(0, limit)
      .map((r) =>
        r.status === undefined
          ? {
              runId: r.runId,
              status: "failed" as const,
              startedAt: r.startedAt,
              detail: { ...(r.detail ?? {}), abandoned: true },
            }
          : {
              runId: r.runId,
              status: r.status as ZohoCatalogueRunEnd["status"],
              startedAt: r.startedAt,
              detail: r.detail ?? {},
            },
      );
  }
  async passFigures(runId: string) {
    const byModule = { Products: emptySummary(), Print_Products: emptySummary() };
    const held: number[] = [];
    for (const o of this.forRun(runId)) {
      byModule[o.module][o.outcome] += 1;
      if (o.outcome === "hold" && o.zohoModifiedAt) held.push(o.zohoModifiedAt.getTime());
    }
    return { byModule, oldestHoldAt: held.length > 0 ? new Date(Math.min(...held)) : null };
  }
  async purgeExpired() {
    return { outcomes: 0, runs: 0 };
  }
  async find(_mode: "dry_run", module: ZohoCatalogueModule, id: string) {
    const row = this.ledgerRows.get(`${module}|${id}`);
    return row ? { zohoRecordId: id, facts: row.facts, goneAt: row.goneAt } : null;
  }
  async assessedVersions(_mode: "dry_run", module: ZohoCatalogueModule, ids: readonly string[]) {
    const found = new Map<string, Date>();
    for (const id of ids) {
      const at = this.ledgerRows.get(`${module}|${id}`)?.assessedModifiedAt;
      if (at) found.set(id, at);
    }
    return found;
  }
  async markSeen(_mode: "dry_run", records: readonly ZohoCatalogueSeenRecord[], now: Date) {
    for (const r of records) {
      const key = `${r.module}|${r.zohoRecordId}`;
      const before = this.ledgerRows.get(key)?.assessedModifiedAt ?? null;
      const after = r.assessedModifiedAt;
      this.ledgerRows.set(key, {
        assessedModifiedAt: !before ? after : !after || before > after ? before : after,
        lastSeenAt: now,
        goneAt: null,
        facts: r.facts,
      });
    }
  }
  async notSeenSince(
    _mode: "dry_run",
    module: ZohoCatalogueModule,
    since: Date,
    page: ZohoCatalogueUnseenPage,
  ) {
    return [...this.ledgerRows.entries()]
      .map(([key, row]) => ({ id: key.slice(module.length + 1), key, row }))
      .filter(
        ({ key, id, row }) =>
          key.startsWith(`${module}|`) &&
          row.lastSeenAt < since &&
          (row.goneAt !== null) === page.gone &&
          (page.afterId === null || id > page.afterId),
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .slice(0, page.limit)
      .map(({ id, row }) => ({ zohoRecordId: id, facts: row.facts, goneAt: row.goneAt }));
  }
  async markGone(_mode: "dry_run", module: ZohoCatalogueModule, ids: readonly string[], now: Date) {
    for (const id of ids) {
      const row = this.ledgerRows.get(`${module}|${id}`);
      if (row) row.goneAt ??= now;
    }
  }
  forRun(runId: string) {
    return [...this.outcomes.values()].filter((o) => o.runId === runId);
  }
}

type ReaderPages = { originals?: CatalogueOriginal[][]; runs?: CataloguePrintRun[][] };

function fakeReader(pages: ReaderPages, overrides: Partial<ZohoCatalogueMasterReader> = {}) {
  const since: Record<string, (Date | null)[]> = { Products: [], Print_Products: [] };
  const reader: ZohoCatalogueMasterReader = {
    fetchPrintRun: vi.fn(async (id: string) => pages.runs?.flat().find((r) => r.id === id) ?? null),
    fetchOriginal: vi.fn(
      async (id: string) => pages.originals?.flat().find((p) => p.id === id) ?? null,
    ),
    async *printRunsModifiedSince(from) {
      since.Print_Products?.push(from);
      for (const page of pages.runs ?? []) yield page;
    },
    async *originalsModifiedSince(from) {
      since.Products?.push(from);
      for (const page of pages.originals ?? []) yield page;
    },
    runsOfOriginal: vi.fn(async () => []),
    probePrintProducts: vi.fn(async () => undefined),
    ...overrides,
  };
  return { reader, since };
}

const originalEntry = registerEntry();

function setup(
  pages: ReaderPages,
  overrides: Partial<CatalogueSyncDeps> = {},
  readerOverrides: Partial<ZohoCatalogueMasterReader> = {},
) {
  const store = new MemoryStore();
  const { reader, since } = fakeReader(pages, readerOverrides);
  const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
  const entries: ArtworkRegisterEntry[] = [originalEntry];
  const deps: CatalogueSyncDeps = {
    mode: "dry_run",
    allowlist: new Set([MAIN_RUN_ID]),
    reader,
    register: {
      findById: async (id) => entries.find((e) => e.id === id) ?? null,
      findByZohoProductId: async (id) => entries.find((e) => e.zohoProductId === id) ?? null,
      findByStockCode: async (code) => entries.find((e) => e.stockCode === code) ?? null,
      highestStockNumber: async (series: StockCodeSeries) =>
        series.artist === "QZ" && series.second === "GAC" ? 7 : null,
    },
    shop: { listingFor: async () => null, sales: async () => NO_SALES },
    registry: {
      read: async () => ({
        artists: [{ code: "QZ", zohoArtistId: ARTIST_ZOHO_ID, name: "Test Painter" }],
        collections: [{ artistCode: "QZ", code: "GAC", name: "GAC" }],
        makers: [],
      }),
    },
    report: store,
    watermark: store,
    ledger: store,
    creditsRemaining: () => null,
    creditFloor: creditFloorOf(50_000, 20),
    log,
    now: () => NOW,
    ...overrides,
  };
  return { service: new ZohoCatalogueSyncService(deps), store, reader, since, log };
}

describe("ZohoCatalogueSyncService", () => {
  it("does nothing and never calls Zoho while off", async () => {
    const { service, reader, store } = setup({ runs: [[printRun()]] }, { mode: "off" });
    expect(await service.runNightly()).toEqual({ ran: false, reason: "mode_off" });
    expect(await service.runIncremental()).toEqual({ ran: false, reason: "mode_off" });
    await service.processPrintNotice({ recordId: MAIN_RUN_ID, eventKey: "k1" });
    expect(reader.fetchPrintRun).not.toHaveBeenCalled();
    expect(reader.probePrintProducts).not.toHaveBeenCalled();
    expect(store.outcomes.size).toBe(0);
  });

  it("reports every original and run in the nightly pass and sets each module's watermark", async () => {
    const { service, store, since } = setup({
      originals: [[original({ modifiedAt: at(1) })]],
      runs: [[printRun({ modifiedAt: at(5) })]],
    });
    const result = await service.runNightly();
    expect(result).toEqual({ ran: true, runId: "nightly:dry_run:2026-11-23", status: "finished" });
    expect(since).toEqual({ Products: [null], Print_Products: [null] });
    expect(store.marks.get("Products")).toEqual(at(1));
    expect(store.marks.get("Print_Products")).toEqual(at(5));
    const outcomes = store.forRun("nightly:dry_run:2026-11-23");
    expect(outcomes.map((o) => [o.module, o.outcome, o.code])).toEqual([
      ["Products", "create", "LAX-ORI-QZ-GAC-26-0008"],
      ["Print_Products", "create", "LAX-PRT-QZ-GAC-26-0007-A2-COT"],
    ]);
    expect(store.runs.get("nightly:dry_run:2026-11-23")).toMatchObject({
      kind: "nightly",
      status: "finished",
      readProducts: 1,
      readPrintProducts: 1,
    });
  });

  it("reports two new originals of one series in a pass with two different numbers", async () => {
    const { service, store } = setup({
      originals: [
        [original({ id: "4500000000000000111" }), original({ id: "4500000000000000112" })],
      ],
    });
    await service.runNightly();
    expect(store.forRun("nightly:dry_run:2026-11-23").map((o) => o.code)).toEqual([
      "LAX-ORI-QZ-GAC-26-0008",
      "LAX-ORI-QZ-GAC-26-0009",
    ]);
  });

  it("waits for the first nightly pass before the 15-minute check reads anything", async () => {
    const { service, reader } = setup({ runs: [[printRun()]] });
    expect(await service.runIncremental()).toEqual({ ran: false, reason: "no_watermark_yet" });
    expect(reader.probePrintProducts).not.toHaveBeenCalled();
  });

  it("reads from each module's watermark less the overlap in the 15-minute check, and moves it forward only", async () => {
    const { service, store, since } = setup({
      runs: [[printRun({ modifiedAt: at(20) })]],
    });
    store.marks.set("Products", at(30));
    store.marks.set("Print_Products", at(10));
    const result = await service.runIncremental();
    expect(result).toMatchObject({ ran: true, status: "finished" });
    expect(since).toEqual({ Products: [at(25)], Print_Products: [at(5)] });
    expect(CATALOGUE_WATERMARK_OVERLAP_MS).toBe(5 * 60_000);
    expect(store.marks.get("Print_Products")).toEqual(at(20));
    expect(store.marks.get("Products")).toEqual(at(30));
  });

  it("stops at the credit floor, records why, and moves the watermark only to what it read", async () => {
    let remaining = 20_000;
    const { service, store, log } = setup(
      {
        runs: [
          [printRun({ id: "4600000000000000201", modifiedAt: at(5) })],
          [printRun({ id: "4600000000000000202", modifiedAt: at(9) })],
        ],
      },
      { creditsRemaining: () => remaining },
    );
    store.marks.set("Products", at(0));
    store.marks.set("Print_Products", at(0));
    // Plenty at the start; after the first run page Zoho reports less than 20% of 50,000.
    const report = store.record.bind(store);
    store.record = async (...args) => {
      await report(...args);
      if (args[2][0]?.module === "Print_Products") remaining = 9_999;
    };
    const result = await service.runIncremental();
    expect(result).toMatchObject({ ran: true, status: "stopped_credit_floor" });
    expect(store.runs.get(result.ran ? result.runId : "")).toMatchObject({
      status: "stopped_credit_floor",
      creditsRemaining: 9_999,
      readPrintProducts: 1,
    });
    // The newest time processed: the next check reads it again through the overlap.
    expect(store.marks.get("Print_Products")).toEqual(at(5));
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ alert: "zoho_catalogue_credit_floor", floor: 10_000 }),
      expect.any(String),
    );
  });

  it("does not start a pass below the floor, but still handles a notice", async () => {
    const { service, store, reader } = setup(
      { runs: [[printRun()]] },
      { creditsRemaining: () => 500 },
    );
    const result = await service.runNightly();
    expect(result).toMatchObject({ status: "stopped_credit_floor" });
    expect(store.forRun("nightly:dry_run:2026-11-23")).toHaveLength(0);
    await service.processPrintNotice({ recordId: MAIN_RUN_ID, eventKey: "k2" });
    expect(reader.fetchPrintRun).toHaveBeenCalledWith(MAIN_RUN_ID);
    expect(store.forRun("notice:k2")).toHaveLength(1);
  });

  it("stops a pass when the token may not read Print_Products, and names the scope", async () => {
    const scopes = new ZohoScopeHealth({ log: { warn: vi.fn(), info: vi.fn() } as never });
    const refused = new CrmGatewayError({
      code: "OAUTH_SCOPE_MISMATCH",
      message: "scope",
      status: 401,
      retryable: false,
    });
    const { service, store } = setup(
      { runs: [[printRun()]] },
      { scopes },
      { probePrintProducts: vi.fn(async () => Promise.reject(refused)) },
    );
    expect(await service.runNightly()).toMatchObject({ status: "scope_missing" });
    expect(store.forRun("nightly:dry_run:2026-11-23")).toHaveLength(0);
    expect(scopes.missingScopes()).toEqual([
      expect.objectContaining({ scope: PRINT_PRODUCTS_SCOPE, refusal: "scope_missing" }),
    ]);
  });

  it("confirms the scope again once Zoho answers", async () => {
    const scopes = new ZohoScopeHealth({ log: { warn: vi.fn(), info: vi.fn() } as never });
    scopes.recordRefused(PRINT_PRODUCTS_SCOPE, "scope_missing", "catalogue_master");
    const { service } = setup({}, { scopes });
    await service.runNightly();
    expect(scopes.missingScopes()).toEqual([]);
  });

  it("records a failed pass and fails the job, so it lands on Failed jobs", async () => {
    const { service, store } = setup(
      {},
      {},
      { probePrintProducts: vi.fn(async () => Promise.reject(new Error("network down"))) },
    );
    await expect(service.runNightly()).rejects.toThrow("zoho_catalogue_pass_failed");
    expect(store.runs.get("nightly:dry_run:2026-11-23")).toMatchObject({
      status: "failed",
      detail: expect.objectContaining({ error: "network down" }),
    });
  });

  it("reports a print notice under the notice's run, with the allow-list marked", async () => {
    const { service, store } = setup({ runs: [[printRun()]] });
    await service.processPrintNotice({ recordId: MAIN_RUN_ID, eventKey: "k3" });
    const [result] = store.forRun("notice:k3");
    expect(result).toMatchObject({
      outcome: "create",
      detail: expect.objectContaining({ allowlisted: true }),
    });
  });

  it("reports a run deleted in Zoho as left out when it has no sales in LAX", async () => {
    const { service, store } = setup({ runs: [] });
    await service.processPrintNotice({ recordId: "4600000000000000999", eventKey: "k4" });
    expect(store.forRun("notice:k4")[0]).toMatchObject({
      outcome: "skipped",
      reason: "not_found_in_zoho",
    });
  });

  it("holds a run deleted in Zoho that has sales in LAX", async () => {
    const printRow = registerEntry({
      id: "00000000-0000-4000-8000-0000000000a2",
      zohoProductId: MAIN_RUN_ID,
      stockCode: "LAX-PRT-QZ-GAC-26-0007",
      kind: "print",
      sourceOriginalId: originalEntry.id,
    });
    const { service, store } = setup(
      { runs: [] },
      {
        register: {
          findById: async (id) => (id === originalEntry.id ? originalEntry : null),
          findByZohoProductId: async (id) => (id === MAIN_RUN_ID ? printRow : null),
          findByStockCode: async () => null,
          highestStockNumber: async () => null,
        },
        shop: {
          listingFor: async (q) =>
            q.originalZohoId === ORIGINAL_ZOHO_ID
              ? {
                  artworkId: "00000000-0000-4000-8000-0000000000b1",
                  title: "Quiet Harbour (prints)",
                  runKind: "limited",
                  runSize: 24,
                  allocBuyer: 10,
                  allocArtist: 10,
                  allocLax: 4,
                  printSize: "A2",
                  printPaper: "COT",
                  printPricePence: 45_000,
                  printPriceFloorPence: null,
                }
              : null,
          sales: async () => ({
            firstSaleAt: T0,
            highestNumber: 2,
            allocated: { COL: 1, ART: 1, LAX: 0 },
          }),
        },
      },
    );
    await service.processPrintNotice({ recordId: MAIN_RUN_ID, eventKey: "k5" });
    expect(store.forRun("notice:k5")[0]).toMatchObject({
      outcome: "hold",
      reason: "run_deleted_with_sales",
      code: "LAX-PRT-QZ-GAC-26-0007",
    });
  });

  it("alerts the nightly figures: holds, the oldest hold and drift", async () => {
    const { service, log } = setup({
      runs: [[printRun({ modifiedAt: at(3), linkedOriginalArtwork: "4500000000000000777" })]],
    });
    await service.runNightly();
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        alert: "zoho_catalogue_nightly",
        holds: { Products: 0, Print_Products: 1 },
        oldestHoldAt: at(3).toISOString(),
        drift: { Products: 0, Print_Products: 0 },
      }),
      expect.any(String),
    );
  });

  it("alerts reconcile lag when no 15-minute check has finished for over an hour", async () => {
    const { service, store, log } = setup({});
    store.lastIncremental = new Date(NOW.getTime() - 61 * 60_000);
    await service.runNightly();
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ alert: "zoho_catalogue_reconcile_lag" }),
      expect.any(String),
    );
  });

  it("reads the original behind an artwork notice too, without failing it when Zoho has none", async () => {
    const { service, store } = setup({ originals: [[original()]] });
    await service.processOriginalNotice({ productId: "4500000000000000111", eventKey: "k6" });
    expect(store.forRun("notice:k6")[0]).toMatchObject({ outcome: "create", module: "Products" });
    await service.processOriginalNotice({ productId: "4500000000000000000", eventKey: "k7" });
    expect(store.forRun("notice:k7")).toHaveLength(0);
  });
  describe("each record version is assessed once", () => {
    it("skips a version the overlap reads again, and assesses a newer save", async () => {
      const first = printRun({ id: "4600000000000000201", modifiedAt: at(5) });
      const { service, store } = setup({ runs: [[first]] });
      store.marks.set("Products", at(0));
      store.marks.set("Print_Products", at(0));
      await store.markSeen(
        "dry_run",
        [
          {
            module: "Print_Products",
            zohoRecordId: first.id,
            assessedModifiedAt: at(5),
            facts: {},
          },
        ],
        NOW,
      );
      const repeat = await service.runIncremental();
      expect(store.forRun(repeat.ran ? repeat.runId : "")).toEqual([]);
      expect(store.marks.get("Print_Products")).toEqual(at(5));

      const later = setup({ runs: [[{ ...first, modifiedAt: at(6) }]] });
      later.store.marks.set("Products", at(0));
      later.store.marks.set("Print_Products", at(0));
      later.store.ledgerRows.set(`Print_Products|${first.id}`, {
        assessedModifiedAt: at(5),
        lastSeenAt: NOW,
        goneAt: null,
        facts: {},
      });
      const saved = await later.service.runIncremental();
      expect(later.store.forRun(saved.ran ? saved.runId : "")).toHaveLength(1);
      expect(later.store.ledgerRows.get(`Print_Products|${first.id}`)?.assessedModifiedAt).toEqual(
        at(6),
      );
    });

    it("skips a notice for a version a pass already assessed, and the nightly pass assesses all", async () => {
      const run = printRun({ modifiedAt: at(5) });
      const { service, store } = setup({ runs: [[run]] });
      await service.runNightly();
      expect(store.ledgerRows.get(`Print_Products|${run.id}`)?.assessedModifiedAt).toEqual(at(5));
      await service.processPrintNotice({ recordId: run.id, eventKey: "k-same" });
      expect(store.forRun("notice:k-same")).toEqual([]);
      // The next nightly pass assesses it again: LAX's side can drift without a Zoho edit.
      const again = setup({ runs: [[run]] }, { now: () => new Date(NOW.getTime() + 86_400_000) });
      for (const [key, row] of store.ledgerRows) again.store.ledgerRows.set(key, row);
      const next = await again.service.runNightly();
      expect(again.store.forRun(next.ran ? next.runId : "")).toHaveLength(1);
    });
  });

  describe("runs deleted in Zoho", () => {
    const COMPANION_ID = "4600000000000000299";
    const companionFacts = {
      originalZohoId: ORIGINAL_ZOHO_ID,
      runRole: "Companion",
      printSize: "A3",
      printPaper: "COT",
    };

    function seenBefore(store: MemoryStore) {
      store.ledgerRows.set(`Print_Products|${COMPANION_ID}`, {
        assessedModifiedAt: at(1),
        lastSeenAt: new Date(NOW.getTime() - 86_400_000),
        goneAt: null,
        facts: companionFacts,
      });
    }

    it("finds a run the nightly pass no longer reads, confirms it once, and judges it on its own sales", async () => {
      const listingFor = vi.fn(async () => ({
        artworkId: "shop-a3",
        title: "Quiet Harbour A3",
        runKind: "limited" as const,
        runSize: 10,
        allocBuyer: 6,
        allocArtist: 2,
        allocLax: 2,
        printSize: "A3",
        printPaper: "COT",
        printPricePence: 20_000,
        printPriceFloorPence: 10_000,
      }));
      const sales = vi.fn(async () => ({ ...NO_SALES, allocated: { COL: 2, ART: 0, LAX: 0 } }));
      const { service, store, reader } = setup(
        { runs: [[printRun({ modifiedAt: at(5) })]] },
        { shop: { listingFor, sales } },
      );
      seenBefore(store);
      const result = await service.runNightly();
      expect(reader.fetchPrintRun).toHaveBeenCalledWith(COMPANION_ID);
      expect(listingFor).toHaveBeenCalledWith({
        originalZohoId: ORIGINAL_ZOHO_ID,
        role: "companion",
        printSize: "A3",
        printPaper: "COT",
      });
      const deleted = store
        .forRun(result.ran ? result.runId : "")
        .find((o) => o.zohoRecordId === COMPANION_ID);
      expect(deleted).toMatchObject({
        outcome: "hold",
        reason: "run_deleted_with_sales",
        detail: expect.objectContaining({ listingFrom: "last_read" }),
      });
      expect(store.ledgerRows.get(`Print_Products|${COMPANION_ID}`)?.goneAt).toEqual(NOW);

      // The next night it is still held, without asking Zoho again.
      const next = setup(
        { runs: [[printRun({ modifiedAt: at(5) })]] },
        { shop: { listingFor, sales }, now: () => new Date(NOW.getTime() + 86_400_000) },
      );
      for (const [key, row] of store.ledgerRows) next.store.ledgerRows.set(key, row);
      const second = await next.service.runNightly();
      expect(next.reader.fetchPrintRun).not.toHaveBeenCalled();
      expect(
        next.store
          .forRun(second.ran ? second.runId : "")
          .find((o) => o.zohoRecordId === COMPANION_ID)?.outcome,
      ).toBe("hold");
    });

    it("reports a deleted run without sales once, and leaves alone one Zoho still has", async () => {
      const { service, store } = setup({ runs: [[printRun({ modifiedAt: at(5) })]] });
      seenBefore(store);
      const result = await service.runNightly();
      expect(
        store.forRun(result.ran ? result.runId : "").find((o) => o.zohoRecordId === COMPANION_ID),
      ).toMatchObject({ outcome: "skipped", reason: "not_found_in_zoho" });

      const still = printRun({ id: COMPANION_ID, modifiedAt: at(7) });
      const present = setup(
        { runs: [[printRun({ modifiedAt: at(5) })]] },
        {},
        { fetchPrintRun: vi.fn(async () => still) },
      );
      seenBefore(present.store);
      const run = await present.service.runNightly();
      expect(
        present.store.forRun(run.ran ? run.runId : "").some((o) => o.zohoRecordId === COMPANION_ID),
      ).toBe(false);
      expect(present.store.ledgerRows.get(`Print_Products|${COMPANION_ID}`)?.goneAt).toBeNull();
    });

    describe("more than a pass's worth of deletions", () => {
      const DAY = 86_400_000;
      // Apart from the fixtures' ids (4600000000000000201 is the main run every pass reads).
      const runId = (n: number) => `47000000000${String(n).padStart(8, "0")}`;
      const missing = (store: MemoryStore, ids: readonly string[], goneAt: Date | null) => {
        for (const id of ids) {
          store.ledgerRows.set(`Print_Products|${id}`, {
            assessedModifiedAt: at(1),
            lastSeenAt: new Date(NOW.getTime() - DAY),
            goneAt,
            facts: companionFacts,
          });
        }
      };
      /** One nightly pass on a given day, carrying the ledger over from the night before. */
      async function night(
        day: number,
        ledger: Map<string, LedgerRow>,
        before?: (store: MemoryStore) => void,
      ) {
        const pass = setup(
          { runs: [[printRun({ modifiedAt: at(5) })]] },
          { now: () => new Date(NOW.getTime() + day * DAY) },
        );
        for (const [key, row] of ledger) pass.store.ledgerRows.set(key, row);
        before?.(pass.store);
        const result = await pass.service.runNightly();
        const outcomes = pass.store.forRun(result.ran ? result.runId : "");
        return { ...pass, outcomes };
      }

      it("confirms a new deletion even when more than the limit are already gone", async () => {
        const ledger = new Map<string, LedgerRow>();
        const holder = new MemoryStore();
        // 250 runs deleted long ago, all with lower ids than the one deleted now.
        missing(
          holder,
          Array.from({ length: 250 }, (_, n) => runId(n)),
          new Date(NOW.getTime() - 30 * DAY),
        );
        missing(holder, [runId(9_999)], null);
        for (const [key, row] of holder.ledgerRows) ledger.set(key, row);

        const { reader, store, outcomes } = await night(0, ledger);
        expect(reader.fetchPrintRun).toHaveBeenCalledTimes(1);
        expect(reader.fetchPrintRun).toHaveBeenCalledWith(runId(9_999));
        expect(store.ledgerRows.get(`Print_Products|${runId(9_999)}`)?.goneAt).toEqual(NOW);
        expect(outcomes.filter((o) => o.zohoRecordId === runId(9_999))).toHaveLength(1);
      });

      it("confirms a backlog over several nights with a cursor, each run once, the newest too", async () => {
        const LOW_ID = "4699999999999999999";
        const total = 2 * DELETED_RUN_CHECK_LIMIT + 50;
        const seed = new MemoryStore();
        missing(
          seed,
          Array.from({ length: total }, (_, n) => runId(n)),
          null,
        );
        let ledger = new Map(seed.ledgerRows);
        const asked = new Map<string, number>();
        const backlogWarned: boolean[] = [];
        let reported = 0;
        for (let day = 0; day < 3; day += 1) {
          const pass = await night(day, ledger, (store) => {
            // A run with a lower id than the whole backlog is deleted before the second night.
            if (day === 1) missing(store, [LOW_ID], null);
          });
          for (const [id] of vi.mocked(pass.reader.fetchPrintRun).mock.calls) {
            asked.set(id, (asked.get(id) ?? 0) + 1);
          }
          expect(vi.mocked(pass.reader.fetchPrintRun).mock.calls.length).toBeLessThanOrEqual(
            DELETED_RUN_CHECK_LIMIT,
          );
          reported += pass.outcomes.filter((o) => o.reason === "not_found_in_zoho").length;
          backlogWarned.push(
            pass.log.warn.mock.calls.some(
              ([fields]) =>
                (fields as { alert?: string }).alert === "zoho_catalogue_deleted_backlog",
            ),
          );
          ledger = pass.store.ledgerRows;
        }
        // Every missing run was asked about exactly once and reported once, and all are gone.
        expect(asked.size).toBe(total + 1);
        expect(asked.has(LOW_ID)).toBe(true);
        expect([...asked.values()].every((n) => n === 1)).toBe(true);
        expect(reported).toBe(total + 1);
        for (let n = 0; n < total; n += 1) {
          expect(ledger.get(`Print_Products|${runId(n)}`)?.goneAt, runId(n)).not.toBeNull();
        }
        expect(backlogWarned).toEqual([true, true, false]);
      });
    });

    it("never looks for deleted runs in a pass that stopped early", async () => {
      const { service, store, reader } = setup(
        { runs: [[printRun({ modifiedAt: at(5) })]] },
        { creditsRemaining: () => 1 },
      );
      seenBefore(store);
      await service.runNightly();
      expect(reader.fetchPrintRun).not.toHaveBeenCalled();
    });
  });

  it("seeds the reconcile-lag gauge from the last finished check at start-up", async () => {
    const { service, store } = setup({});
    store.lastIncremental = at(40);
    await service.seedGauges();
    const metric = await zohoCatalogueLastIncrementalGauge.get();
    expect(metric.values[0]?.value).toBe(at(40).getTime() / 1000);
  });
});

/** Live mode with LAX Shop, the lock and the holds faked: applying returns the assessment. */
function liveDeps(
  applyRun: CatalogueLiveApply["applyRun"] = vi.fn(async (_run, outcome) => outcome),
): Partial<CatalogueSyncDeps> {
  const lock: IZohoCatalogueRecordLock = {
    async tryWithRecordLock(_module, _id, fn) {
      return { acquired: true, value: await fn() };
    },
  };
  return {
    mode: "live",
    allowlist: new Set<string>(),
    live: {
      applyRun,
      applyOriginal: vi.fn(async (_p, outcome) => outcome),
    } as unknown as CatalogueLiveApply,
    lock,
    holds: {
      recordsWaitingFor: async () => [],
      reconcile: vi.fn(async () => undefined),
      openSummary: vi.fn(async () => []),
    } as unknown as NonNullable<CatalogueSyncDeps["holds"]>,
  };
}

const HOUR = 60 * 60_000;

describe("fullPassBackoff", () => {
  const pass = (status: "finished" | "failed" | "stopped_credit_floor", h: number, list = "") => ({
    runId: `full:${h}`,
    status,
    startedAt: new Date(NOW.getTime() + h * HOUR),
    detail: { allowlist: list },
  });

  it("is null when the newest full pass finished, or none ran", () => {
    expect(fullPassBackoff([], "")).toBeNull();
    expect(fullPassBackoff([pass("finished", 2), pass("failed", 1)], "")).toBeNull();
  });

  it("counts the failures in a row under this list and doubles the wait up to the cap", () => {
    const one = fullPassBackoff([pass("failed", 0), pass("finished", -1)], "");
    expect(one).toMatchObject({ failures: 1, lastStatus: "failed" });
    expect(one?.retryAt).toEqual(new Date(NOW.getTime() + FULL_PASS_RETRY_BASE_MS));
    const three = fullPassBackoff(
      [pass("stopped_credit_floor", 0), pass("failed", -1), pass("failed", -2)],
      "",
    );
    expect(three).toMatchObject({ failures: 3, lastStatus: "stopped_credit_floor" });
    expect(three?.retryAt).toEqual(new Date(NOW.getTime() + 4 * FULL_PASS_RETRY_BASE_MS));
    const many = fullPassBackoff(
      Array.from({ length: 10 }, (_, i) => pass("failed", -i)),
      "",
    );
    expect(many?.retryAt).toEqual(new Date(NOW.getTime() + FULL_PASS_RETRY_MAX_MS));
  });

  it("counts a full pass that finished while LAX Shop refused records as failed", () => {
    const refused = { ...pass("finished", 0), detail: { allowlist: "", flagsOutOfOrder: 3 } };
    const backoff = fullPassBackoff([refused, pass("finished", -1)], "");
    expect(backoff).toMatchObject({ failures: 1, lastStatus: "flags_out_of_order" });
    expect(backoff?.retryAt).toEqual(new Date(NOW.getTime() + FULL_PASS_RETRY_BASE_MS));
    // A clean finish after it ends the count.
    expect(fullPassBackoff([pass("finished", 1), refused], "")).toBeNull();
  });

  it("counts a full pass abandoned while running (listed as failed) like any other failure", () => {
    const abandoned = { ...pass("failed", 0), detail: { allowlist: "", abandoned: true } };
    expect(fullPassBackoff([abandoned, pass("failed", -1)], "")).toMatchObject({
      failures: 2,
      lastStatus: "failed",
    });
  });

  it("does not count failures under another allow-list", () => {
    expect(fullPassBackoff([pass("failed", 0, "a,b")], "")).toBeNull();
    expect(
      fullPassBackoff([pass("failed", 0), pass("failed", -1, "a,b"), pass("failed", -2)], ""),
    ).toMatchObject({ failures: 1 });
  });
});

describe("ZohoCatalogueSyncService live: a full pass for the allow-list that fails", () => {
  function liveSetup() {
    let clock = NOW;
    let fullReadFails = true;
    const ctx = setup(
      { runs: [[printRun({ modifiedAt: at(5) })]] },
      { ...liveDeps(), now: () => clock },
      {
        async *printRunsModifiedSince(from) {
          if (from === null && fullReadFails) throw new Error("Zoho answered 500");
          yield [printRun({ modifiedAt: at(5) })];
        },
      },
    );
    // A dry run reached here before live was switched on (cut-over step 8).
    ctx.store.marks.set("Products", at(1));
    ctx.store.marks.set("Print_Products", at(1));
    return {
      ...ctx,
      advance: (ms: number) => {
        clock = new Date(clock.getTime() + ms);
      },
      heal: () => {
        fullReadFails = false;
      },
      breakAgain: () => {
        fullReadFails = true;
      },
      kinds: () =>
        [...ctx.store.runs.values()]
          .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
          .map((r) => `${r.runId.split(":")[0]}:${r.status}`),
    };
  }

  it("falls back to incremental checks, retries with a doubling wait, alerts from the second failure and clears once one finishes", async () => {
    const { service, store, log, advance, heal, kinds } = liveSetup();

    // Live just switched on: the first check is a full pass, and it fails.
    await expect(service.runIncremental()).rejects.toThrow(/zoho_catalogue_pass_failed/);
    expect(kinds()).toEqual(["full:failed"]);
    expect(log.warn).not.toHaveBeenCalledWith(
      expect.objectContaining({ alert: "zoho_catalogue_full_pass_failing" }),
      expect.any(String),
    );

    // The next checks within the hour are incremental, and say the full pass waits.
    advance(15 * 60_000);
    const waiting = await service.runIncremental();
    if (!waiting.ran) throw new Error("check did not run");
    expect(waiting.runId.startsWith("incremental:live:")).toBe(true);
    expect(store.runs.get(waiting.runId)?.detail).toMatchObject({
      fullPassPending: {
        failures: 1,
        lastStatus: "failed",
        retryAt: new Date(NOW.getTime() + FULL_PASS_RETRY_BASE_MS).toISOString(),
      },
    });
    expect((await zohoCatalogueFullPassFailuresGauge.get()).values[0]?.value).toBe(1);

    // After the hour the full pass is tried again; failing twice in a row alerts.
    advance(FULL_PASS_RETRY_BASE_MS);
    await expect(service.runIncremental()).rejects.toThrow(/zoho_catalogue_pass_failed/);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        alert: "zoho_catalogue_full_pass_failing",
        failuresInARow: 2,
        nextFullPassAt: expect.any(String),
      }),
      expect.any(String),
    );
    expect((await zohoCatalogueFullPassFailuresGauge.get()).values[0]?.value).toBe(2);

    // The wait doubles: an hour later it is still incremental.
    advance(FULL_PASS_RETRY_BASE_MS);
    const still = await service.runIncremental();
    if (!still.ran) throw new Error("check did not run");
    expect(still.runId.startsWith("incremental:live:")).toBe(true);
    expect(kinds().filter((k) => k.startsWith("full:"))).toHaveLength(2);

    // Two hours after the second failure it is tried again; it finishes, and the checks after it
    // are incremental with nothing pending.
    heal();
    advance(FULL_PASS_RETRY_BASE_MS);
    const retried = await service.runIncremental();
    if (!retried.ran) throw new Error("check did not run");
    expect(retried).toMatchObject({ status: "finished" });
    expect(retried.runId.startsWith("full:live:")).toBe(true);
    expect((await zohoCatalogueFullPassFailuresGauge.get()).values[0]?.value).toBe(0);
    advance(15 * 60_000);
    const after = await service.runIncremental();
    if (!after.ran) throw new Error("check did not run");
    expect(after.runId.startsWith("incremental:live:")).toBe(true);
    expect(store.runs.get(after.runId)?.detail).not.toHaveProperty("fullPassPending");
  });

  it("counts a full pass whose worker died mid-run once it is older than the bound, and backs off", async () => {
    const { service, store, advance, log } = liveSetup();
    // A worker started the allow-list's full pass and died: the run stays `running`.
    await store.startRun({
      runId: "full:live:crashed",
      kind: "nightly",
      mode: "live",
      startedAt: new Date(NOW.getTime() - FULL_PASS_ABANDONED_AFTER_MS - 60_000),
      detail: { allowlist: "" },
    });
    expect(store.runs.get("full:live:crashed")?.status).toBeUndefined();
    // Its hour of backoff is over, so this check retries the full pass; that one fails too, and
    // with the crash counted it is the second failure in a row, which alerts.
    await expect(service.runIncremental()).rejects.toThrow(/zoho_catalogue_pass_failed/);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ alert: "zoho_catalogue_full_pass_failing", failuresInARow: 2 }),
      expect.any(String),
    );
    // The full pass recorded its allow-list when it started, so a crash of it counts the same way.
    const full = [...store.runs.values()].find(
      (r) => r.runId.startsWith("full:live:") && r.runId !== "full:live:crashed",
    );
    expect(full?.detail).toMatchObject({ allowlist: "" });
    // The next check waits: two failures in a row means two hours after the last.
    advance(15 * 60_000);
    const check = await service.runIncremental();
    if (!check.ran) throw new Error("check did not run");
    expect(check.runId.startsWith("incremental:live:")).toBe(true);
    expect(store.runs.get(check.runId)?.detail).toMatchObject({
      fullPassPending: { failures: 2, lastStatus: "failed" },
    });
  });

  it("keeps the failures gauge after failed nightly passes under an unchanged allow-list", async () => {
    const { service, advance, heal, breakAgain, kinds } = liveSetup();
    // A full pass finished under this list, so the checks after it are incremental.
    heal();
    expect(await service.runNightly()).toMatchObject({ status: "finished" });
    // Then two nightly passes fail in a row.
    breakAgain();
    for (let night = 0; night < 2; night += 1) {
      advance(24 * HOUR);
      await expect(service.runNightly()).rejects.toThrow(/zoho_catalogue_pass_failed/);
    }
    expect(kinds()).toEqual(["nightly:finished", "nightly:failed", "nightly:failed"]);
    expect((await zohoCatalogueFullPassFailuresGauge.get()).values[0]?.value).toBe(2);
    advance(15 * 60_000);
    const check = await service.runIncremental();
    if (!check.ran) throw new Error("check did not run");
    expect(check.runId.startsWith("incremental:live:")).toBe(true);
    // Nothing finished since, so the gauge still says two in a row.
    expect((await zohoCatalogueFullPassFailuresGauge.get()).values[0]?.value).toBe(2);
  });

  it("counts a full pass stopped at the credit floor as failed, and the nightly pass still runs in full", async () => {
    let credits: number | null = 1_000;
    let clock = NOW;
    const { service, store } = setup(
      { runs: [[printRun({ modifiedAt: at(5) })]] },
      { ...liveDeps(), now: () => clock, creditsRemaining: () => credits },
    );
    store.marks.set("Products", at(1));
    store.marks.set("Print_Products", at(1));
    const first = await service.runIncremental();
    expect(first).toMatchObject({ ran: true, status: "stopped_credit_floor" });
    if (!first.ran) throw new Error("check did not run");
    expect(first.runId.startsWith("full:live:")).toBe(true);

    credits = 40_000;
    clock = new Date(clock.getTime() + 15 * 60_000);
    const next = await service.runIncremental();
    if (!next.ran) throw new Error("check did not run");
    expect(next.runId.startsWith("incremental:live:")).toBe(true);

    // The nightly pass is a full pass whatever the backoff, and clears it when it finishes.
    clock = new Date(clock.getTime() + 15 * 60_000);
    const nightly = await service.runNightly();
    expect(nightly).toMatchObject({ ran: true, status: "finished" });
    clock = new Date(clock.getTime() + 15 * 60_000);
    const after = await service.runIncremental();
    if (!after.ran) throw new Error("check did not run");
    expect(after.runId.startsWith("incremental:live:")).toBe(true);
    expect(store.runs.get(after.runId)?.detail).not.toHaveProperty("fullPassPending");
  });
});

describe("ZohoCatalogueSyncService live: flags out of order (worker live, shop-api on lax)", () => {
  const refusal = () =>
    new InventoryPeerRefusedError(
      {
        error: "print_catalogue_master_is_lax",
        message: "LAX Shop still masters the print catalogue.",
      },
      409,
    );

  it("reports apply_failed with the refusal, holds the watermark within the hold window, records it on the pass and alerts once", async () => {
    const applyRun = vi.fn(async () => Promise.reject(refusal()));
    const { service, store, log } = setup(
      {
        runs: [
          [
            printRun({ id: "7000000000000000001", modifiedAt: at(5) }),
            printRun({ id: "7000000000000000002", modifiedAt: at(6) }),
          ],
        ],
      },
      { ...liveDeps(applyRun as unknown as CatalogueLiveApply["applyRun"]) },
    );
    store.marks.set("Products", at(1));
    store.marks.set("Print_Products", at(1));
    // The first live check is a full pass (live just switched on).
    const result = await service.runIncremental();
    if (!result.ran) throw new Error("check did not run");
    expect(result.status).toBe("finished");
    const outcomes = store.forRun(result.runId);
    expect(outcomes.map((o) => [o.outcome, o.reason, o.detail.refusal])).toEqual([
      ["skipped", "apply_failed", "print_catalogue_master_is_lax"],
      ["skipped", "apply_failed", "print_catalogue_master_is_lax"],
    ]);
    // Nothing was applied, so the watermark stops just before the oldest of them.
    expect(store.marks.get("Print_Products")).toEqual(new Date(at(5).getTime() - 1));
    expect(store.runs.get(result.runId)?.detail).toMatchObject({ flagsOutOfOrder: 2 });
    const alerts = log.warn.mock.calls.filter(
      ([fields]) => (fields as { alert?: string }).alert === "zoho_catalogue_flags_out_of_order",
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.[0]).toMatchObject({ records: 2, runId: result.runId });
    expect(log.warn).not.toHaveBeenCalledWith(
      expect.objectContaining({ alert: "zoho_catalogue_apply_failed" }),
      expect.any(String),
    );
    expect((await zohoCatalogueFlagsOutOfOrderGauge.get()).values[0]?.value).toBe(2);
  });

  it("lets the watermark move on after the hold window, and the next full pass applies the refused records once the flags are fixed", async () => {
    let flagsFixed = false;
    let clock = new Date(at(6).getTime() + FLAGS_OUT_OF_ORDER_HOLD_MS + 15 * 60_000);
    const applyRun = vi.fn(async (_run: unknown, outcome: unknown) => {
      if (!flagsFixed) throw refusal();
      return outcome;
    });
    const runs = [
      printRun({ id: "7000000000000000001", modifiedAt: at(5) }),
      printRun({ id: "7000000000000000002", modifiedAt: at(6) }),
    ];
    const { service, store, since } = setup(
      { runs: [runs] },
      {
        ...liveDeps(applyRun as unknown as CatalogueLiveApply["applyRun"]),
        now: () => clock,
      },
    );
    store.marks.set("Products", at(1));
    store.marks.set("Print_Products", at(1));
    const advance = (ms: number) => {
      clock = new Date(clock.getTime() + ms);
    };

    // The first live check is a full pass; every record is refused, and both are older than the
    // hold window, so the watermark moves past them instead of pinning every later check.
    const first = await service.runIncremental();
    if (!first.ran) throw new Error("check did not run");
    expect(first.runId.startsWith("full:live:")).toBe(true);
    expect(store.marks.get("Print_Products")).toEqual(at(6));
    // Not marked assessed, so a full pass reads and applies them again.
    expect(
      store.ledgerRows.get("Print_Products|7000000000000000001")?.assessedModifiedAt ?? null,
    ).toBeNull();

    // The next check is incremental from the moved watermark, and says a full pass waits.
    advance(15 * 60_000);
    const waiting = await service.runIncremental();
    if (!waiting.ran) throw new Error("check did not run");
    expect(waiting.runId.startsWith("incremental:live:")).toBe(true);
    expect(since.Print_Products?.at(-1)).toEqual(
      new Date(at(6).getTime() - CATALOGUE_WATERMARK_OVERLAP_MS),
    );
    expect(store.runs.get(waiting.runId)?.detail).toMatchObject({
      fullPassPending: { failures: 1, lastStatus: "flags_out_of_order" },
    });

    // shop-api is switched to zoho; the retry after the backoff applies both records.
    flagsFixed = true;
    advance(FULL_PASS_RETRY_BASE_MS);
    const retried = await service.runIncremental();
    if (!retried.ran) throw new Error("check did not run");
    expect(retried.runId.startsWith("full:live:")).toBe(true);
    expect(store.runs.get(retried.runId)?.detail).not.toHaveProperty("flagsOutOfOrder");
    expect(store.forRun(retried.runId).map((o) => o.reason)).not.toContain("apply_failed");
    expect((await zohoCatalogueFullPassFailuresGauge.get()).values[0]?.value).toBe(0);

    // Then incremental with nothing pending.
    advance(15 * 60_000);
    const after = await service.runIncremental();
    if (!after.ran) throw new Error("check did not run");
    expect(after.runId.startsWith("incremental:live:")).toBe(true);
    expect(store.runs.get(after.runId)?.detail).not.toHaveProperty("fullPassPending");
  });

  it("alerts for a notice refused the same way, and keeps the generic alert for other failures", async () => {
    const applyRun = vi
      .fn()
      .mockRejectedValueOnce(refusal())
      .mockRejectedValueOnce(new Error("socket hang up"));
    const { service, log } = setup(
      { runs: [[printRun({ modifiedAt: at(5) })]] },
      { ...liveDeps(applyRun as unknown as CatalogueLiveApply["applyRun"]) },
    );
    await service.processPrintNotice({ recordId: MAIN_RUN_ID, eventKey: "k1" });
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ alert: "zoho_catalogue_flags_out_of_order", records: 1 }),
      expect.any(String),
    );
    await service.processPrintNotice({ recordId: MAIN_RUN_ID, eventKey: "k2" });
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ alert: "zoho_catalogue_apply_failed", error: "socket hang up" }),
      expect.any(String),
    );
  });
});
