import {
  type ArtworkRegisterEntry,
  type CodeRegistry,
  type StockCodeSeries,
  deletedPrintRunHolds,
  laxSyncIssue,
  parseStockCode,
  runRoleFromZoho,
} from "@auction/artwork-register-contracts";
import type {
  IArtworkRegisterReader,
  IZohoCatalogueSyncRecordLedger,
  IZohoCatalogueSyncReport,
  IZohoCatalogueSyncWatermark,
  ZohoCatalogueModule,
  ZohoCatalogueOutcomeInput,
  ZohoCatalogueRecordFacts,
  ZohoCatalogueRunKind,
  ZohoCatalogueRunStatus,
  ZohoCatalogueSeenRecord,
} from "@auction/persistence/interfaces";
import type { Logger } from "pino";
import { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import { type ZohoScopeHealth, classifyZohoAccessRefusal } from "../zoho-scope-health.js";
import { assessOriginal, registryArtistCode } from "./assess-original.js";
import { assessPrintRun } from "./assess-print-run.js";
import type {
  CatalogueOriginal,
  CataloguePrintRun,
  CatalogueSiblingRun,
} from "./catalogue-records.js";
import {
  zohoCatalogueCreditFloorGauge,
  zohoCatalogueDriftGauge,
  zohoCatalogueHoldsGauge,
  zohoCatalogueLastIncrementalGauge,
  zohoCatalogueOldestHoldAgeGauge,
} from "./catalogue-sync-metrics.js";
import { type CreditFloor, belowCreditFloor } from "./credit-floor.js";
import type { CodeRegistryReader } from "./drizzle-derived-code-registry.reader.js";
import {
  NO_SALES,
  type PrintRunLaxFactsReader,
  type PrintRunListingQuery,
} from "./print-run-lax-facts.js";
import type { ZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

/**
 * `off` does nothing and never calls Zoho. `dry_run` reads Zoho and LAX and records what LAX
 * would do. There is deliberately no live mode here: the live path ships with the migration and
 * flip (design PR 3), so `ZOHO_PRINT_CATALOGUE_MODE=live` runs this same dry run.
 */
export type CatalogueSyncModeSetting = "off" | "dry_run";

/** The OAuth scope that covers custom modules such as `Print_Products`. */
export const PRINT_PRODUCTS_SCOPE = "ZohoCRM.modules.custom.READ";

/** How long without a finished incremental check before reconcile lag is alerted (4 missed checks). */
export const RECONCILE_LAG_ALERT_MS = 60 * 60_000;

/**
 * The incremental check reads from this long before its watermark. A record saved in the same
 * second as the newest one read, or one Zoho's COQL index shows late, is read on the next check.
 * The record ledger drops a version already assessed, so the overlap costs reads, not repeats.
 */
export const CATALOGUE_WATERMARK_OVERLAP_MS = 5 * 60_000;

/**
 * The most missing runs a nightly pass confirms with Zoho (one read each). Each one confirmed
 * leaves the set still to confirm (marked gone, or seen again), so a larger backlog drains over
 * the next passes instead of starving later deletions.
 */
export const DELETED_RUN_CHECK_LIMIT = 200;

/** Ledger rows read per page while looking for deleted runs. */
export const DELETED_RUN_PAGE_SIZE = 200;

export type CatalogueSyncDeps = {
  mode: CatalogueSyncModeSetting;
  /** Print run ids on `ZOHO_PRINT_CATALOGUE_ALLOWLIST` (the canary of the later live switch). */
  allowlist: ReadonlySet<string>;
  reader: ZohoCatalogueMasterReader;
  register: Pick<
    IArtworkRegisterReader,
    "findById" | "findByZohoProductId" | "findByStockCode" | "highestStockNumber"
  >;
  shop: PrintRunLaxFactsReader;
  registry: CodeRegistryReader;
  report: IZohoCatalogueSyncReport;
  watermark: IZohoCatalogueSyncWatermark;
  /** Which record versions were assessed, and which records a full pass no longer finds. */
  ledger: IZohoCatalogueSyncRecordLedger;
  /** Zoho's last `X-API-CREDITS-REMAINING`, or null before any call. */
  creditsRemaining: () => number | null;
  creditFloor: CreditFloor;
  scopes?: ZohoScopeHealth;
  log: Pick<Logger, "info" | "warn" | "debug">;
  now?: () => Date;
};

export type CatalogueRunResult =
  | { ran: false; reason: "mode_off" | "no_watermark_yet" }
  | { ran: true; runId: string; status: Exclude<ZohoCatalogueRunStatus, "running"> };

const MODE = "dry_run" as const;
const MODULES: readonly ZohoCatalogueModule[] = ["Products", "Print_Products"];

class CreditFloorReached extends Error {}
class ScopeMissing extends Error {}

/** One pass's running state: what it read and the numbers it would issue so far. */
type PassState = {
  read: Record<ZohoCatalogueModule, number>;
  registry: CodeRegistry | null;
  /** Per series, how many codes this pass would already issue after the highest issued. */
  pendingIssued: Map<string, number>;
  highest: Map<string, number | null>;
  siblings: Map<string, CatalogueSiblingRun[]>;
};

function newPass(): PassState {
  return {
    read: { Products: 0, Print_Products: 0 },
    registry: null,
    pendingIssued: new Map(),
    highest: new Map(),
    siblings: new Map(),
  };
}

const seriesKey = (s: StockCodeSeries) => `${s.kind}|${s.artist}|${s.second}`;

/**
 * The catalogue-master inbound sync, dry run only (design section 8, PR 2). Three ways in, one
 * path per record: a print notice (`/webhooks/zoho/print-products`), the 15-minute incremental
 * check (Modified_Time after a watermark per module) and the nightly full pass. Each reads the
 * record from Zoho, reads what LAX holds, decides (create, update, unchanged, hold, skipped) and
 * records the result in `zoho_catalogue_sync_outcome`. Nothing is written to Zoho, to the
 * register or to LAX Shop.
 *
 * Before a pass it confirms the token may read `Print_Products` (scope health). Below the API
 * credit floor the passes stop and only notices are handled.
 */
export class ZohoCatalogueSyncService {
  private readonly now: () => Date;

  constructor(private readonly deps: CatalogueSyncDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** A print notice: reads that run from Zoho and reports it. Not limited by the credit floor. */
  async processPrintNotice(input: { recordId: string; eventKey: string }): Promise<void> {
    if (this.deps.mode === "off") {
      this.deps.log.debug(
        { recordId: input.recordId },
        "zoho print notice ignored: catalogue sync is off",
      );
      return;
    }
    const run = await this.deps.reader.fetchPrintRun(input.recordId);
    if (!run) {
      const known = await this.deps.ledger.find(MODE, "Print_Products", input.recordId);
      const result = await this.deletedRun(input.recordId, known?.facts ?? {});
      await this.deps.report.record(`notice:${input.eventKey}`, MODE, [result], this.now());
      return;
    }
    if (await this.alreadyAssessed("Print_Products", run)) return;
    const result = await this.assessRun(run, newPass());
    await this.deps.report.record(`notice:${input.eventKey}`, MODE, [result], this.now());
    await this.deps.ledger.markSeen(MODE, [seenRecord("Print_Products", run, true)], this.now());
  }

  /** True when this version of the record (id and Modified_Time) was already assessed. */
  private async alreadyAssessed(
    module: ZohoCatalogueModule,
    record: CatalogueOriginal | CataloguePrintRun,
  ): Promise<boolean> {
    if (!record.modifiedAt) return false;
    const versions = await this.deps.ledger.assessedVersions(MODE, module, [record.id]);
    const assessed = versions.get(record.id);
    if (!assessed || assessed.getTime() < record.modifiedAt.getTime()) return false;
    this.deps.log.debug(
      { module, recordId: record.id, modifiedAt: record.modifiedAt.toISOString() },
      "zoho catalogue notice skipped: this version was already assessed",
    );
    return true;
  }

  /** An artwork notice, seen by the catalogue too (the artwork sync handles it as before). */
  async processOriginalNotice(input: { productId: string; eventKey: string }): Promise<void> {
    if (this.deps.mode === "off") return;
    const product = await this.deps.reader.fetchOriginal(input.productId);
    if (!product) return; // the artwork sync reports a deleted Product
    if (await this.alreadyAssessed("Products", product)) return;
    const result = await this.assessOriginalRecord(product, newPass());
    await this.deps.report.record(`notice:${input.eventKey}`, MODE, [result], this.now());
    await this.deps.ledger.markSeen(MODE, [seenRecord("Products", product, true)], this.now());
  }

  /**
   * Sets the reconcile-lag gauge from the last finished incremental check, so a restart does not
   * read as an hour of lag until the next check finishes.
   */
  async seedGauges(): Promise<void> {
    if (this.deps.mode === "off") return;
    const last = await this.deps.report.lastFinishedIncrementalAt(MODE);
    if (last) zohoCatalogueLastIncrementalGauge.set(last.getTime() / 1000);
  }

  /**
   * Every 15 minutes: per module, the records changed after its watermark. Waits for the first
   * nightly pass to set the watermarks, so the first full read runs at night (design 2.5).
   */
  async runIncremental(): Promise<CatalogueRunResult> {
    if (this.deps.mode === "off") return { ran: false, reason: "mode_off" };
    const since = new Map<ZohoCatalogueModule, Date | null>();
    for (const module of MODULES) since.set(module, await this.deps.watermark.get(module, MODE));
    if (MODULES.some((m) => since.get(m) === null)) {
      this.deps.log.info({}, "zoho catalogue incremental check waits for the first nightly pass");
      return { ran: false, reason: "no_watermark_yet" };
    }
    await this.alertReconcileLag();
    const startedAt = this.now();
    const runId = `incremental:${MODE}:${startedAt.toISOString().slice(0, 16)}`;
    return this.runPass("incremental", runId, startedAt, since);
  }

  /** 02:30 London: every record of both modules (full sweep, drift count, alerts). */
  async runNightly(): Promise<CatalogueRunResult> {
    if (this.deps.mode === "off") return { ran: false, reason: "mode_off" };
    await this.alertReconcileLag();
    const startedAt = this.now();
    const runId = `nightly:${MODE}:${startedAt.toISOString().slice(0, 10)}`;
    const since = new Map<ZohoCatalogueModule, Date | null>(MODULES.map((m) => [m, null]));
    return this.runPass("nightly", runId, startedAt, since);
  }

  private async runPass(
    kind: ZohoCatalogueRunKind,
    runId: string,
    startedAt: Date,
    since: ReadonlyMap<ZohoCatalogueModule, Date | null>,
  ): Promise<CatalogueRunResult> {
    const { report, log } = this.deps;
    await report.startRun({ runId, kind, mode: MODE, startedAt });
    const pass = newPass();
    let status: Exclude<ZohoCatalogueRunStatus, "running"> = "finished";
    let error: string | null = null;
    try {
      await this.confirmScopes();
      for (const module of MODULES) {
        await this.readModule(kind, module, runId, since.get(module) ?? null, pass);
      }
      // Only a full read that finished can say a run is gone from Zoho.
      if (kind === "nightly") await this.findDeletedRuns(runId, startedAt);
    } catch (caught) {
      if (caught instanceof CreditFloorReached) status = "stopped_credit_floor";
      else if (caught instanceof ScopeMissing) status = "scope_missing";
      else {
        status = "failed";
        error = caught instanceof Error ? caught.message : String(caught);
      }
    }
    const creditsRemaining = this.deps.creditsRemaining();
    await report.finishRun(runId, {
      status,
      finishedAt: this.now(),
      readProducts: pass.read.Products,
      readPrintProducts: pass.read.Print_Products,
      creditsRemaining,
      detail: {
        creditFloor: this.deps.creditFloor.floor,
        ...(error ? { error } : {}),
      },
    });
    zohoCatalogueCreditFloorGauge.set(status === "stopped_credit_floor" ? 1 : 0);
    if (status === "stopped_credit_floor") {
      log.warn(
        {
          alert: "zoho_catalogue_credit_floor",
          runId,
          creditsRemaining,
          floor: this.deps.creditFloor.floor,
          percent: this.deps.creditFloor.percent,
        },
        "Zoho catalogue pass stopped: API credits are below the floor; notices are still handled",
      );
    }
    if (status === "finished" && kind === "incremental") {
      zohoCatalogueLastIncrementalGauge.set(this.now().getTime() / 1000);
    }
    await this.reportPass(kind, runId, status);
    if (status === "failed") throw new Error(`zoho_catalogue_pass_failed: ${error}`);
    return { ran: true, runId, status };
  }

  /**
   * Reads one module, page by page, and moves its watermark to the newest Modified_Time it
   * processed (never back). The incremental check reads from the watermark less an overlap and
   * skips record versions already assessed. The nightly pass assesses every record, since LAX's
   * side can drift without a Zoho edit.
   */
  private async readModule(
    kind: ZohoCatalogueRunKind,
    module: ZohoCatalogueModule,
    runId: string,
    since: Date | null,
    pass: PassState,
  ): Promise<void> {
    const { reader, report, watermark, ledger } = this.deps;
    const from = since ? new Date(since.getTime() - CATALOGUE_WATERMARK_OVERLAP_MS) : null;
    let newest: Date | null = null;
    try {
      this.checkCredits();
      const pages =
        module === "Products"
          ? reader.originalsModifiedSince(from)
          : reader.printRunsModifiedSince(from);
      for await (const page of pages) {
        const assessed =
          kind === "incremental"
            ? await ledger.assessedVersions(
                MODE,
                module,
                page.map((r) => r.id),
              )
            : new Map<string, Date>();
        const outcomes: ZohoCatalogueOutcomeInput[] = [];
        const seen: ZohoCatalogueSeenRecord[] = [];
        for (const record of page) {
          const repeat = isAssessed(assessed.get(record.id), record.modifiedAt);
          if (!repeat) {
            outcomes.push(
              module === "Products"
                ? await this.assessOriginalRecord(record as CatalogueOriginal, pass)
                : await this.assessRun(record as CataloguePrintRun, pass),
            );
          }
          seen.push(seenRecord(module, record, !repeat));
        }
        await report.record(runId, MODE, outcomes, this.now());
        await ledger.markSeen(MODE, seen, this.now());
        // Pages come oldest first, so every version up to the newest here has been processed.
        for (const record of page) {
          if (record.modifiedAt && (!newest || record.modifiedAt > newest)) {
            newest = record.modifiedAt;
          }
        }
        pass.read[module] += page.length;
        this.checkCredits();
      }
    } finally {
      // A pass that stopped early keeps what it processed; the overlap reads its last second again.
      const to: Date | null = newest;
      if (to && (!since || to > since)) await watermark.advance(module, MODE, to, this.now());
    }
  }

  /**
   * After a full nightly read: runs the ledger saw before but this pass did not. Each one not yet
   * confirmed is confirmed with Zoho once, at most `DELETED_RUN_CHECK_LIMIT` a pass, then judged as
   * deleted: held when it has sales in LAX (`run_deleted_with_sales`, nothing is deleted in LAX),
   * otherwise reported once. Runs already gone cost no Zoho read: every one is judged again, so a
   * hold is reported every night. Both sets are paged by id with a cursor, so old deletions never
   * crowd out new ones, and each page is written before the next is read.
   */
  private async findDeletedRuns(runId: string, startedAt: Date): Promise<void> {
    const { ledger, reader, report, log } = this.deps;

    let confirmed = 0;
    let backlog = false;
    let afterId: string | null = null;
    // Marked gone in this pass: already judged and reported below, so not judged twice.
    const goneNow = new Set<string>();
    confirming: for (;;) {
      const page = await ledger.notSeenSince(MODE, "Print_Products", startedAt, {
        gone: false,
        afterId,
        limit: DELETED_RUN_PAGE_SIZE,
      });
      const outcomes: ZohoCatalogueOutcomeInput[] = [];
      const gone: string[] = [];
      try {
        for (const record of page) {
          if (confirmed >= DELETED_RUN_CHECK_LIMIT) {
            backlog = true;
            break confirming;
          }
          this.checkCredits();
          const still = await reader.fetchPrintRun(record.zohoRecordId);
          confirmed += 1;
          if (still) {
            // Saved while the pass read it, so it moved past the read; the next check assesses it.
            await ledger.markSeen(MODE, [seenRecord("Print_Products", still, false)], this.now());
            continue;
          }
          gone.push(record.zohoRecordId);
          goneNow.add(record.zohoRecordId);
          outcomes.push(await this.deletedRun(record.zohoRecordId, record.facts));
        }
      } finally {
        // Kept even when the credit floor stops the pass: what was confirmed stays confirmed.
        await this.recordDeleted(runId, gone, outcomes);
      }
      afterId = page.at(-1)?.zohoRecordId ?? null;
      if (page.length < DELETED_RUN_PAGE_SIZE) break;
    }

    afterId = null;
    for (;;) {
      const page = await ledger.notSeenSince(MODE, "Print_Products", startedAt, {
        gone: true,
        afterId,
        limit: DELETED_RUN_PAGE_SIZE,
      });
      const held: ZohoCatalogueOutcomeInput[] = [];
      for (const record of page) {
        if (goneNow.has(record.zohoRecordId)) continue;
        const result = await this.deletedRun(record.zohoRecordId, record.facts);
        if (result.outcome === "hold") held.push(result);
      }
      await report.record(runId, MODE, held, this.now());
      afterId = page.at(-1)?.zohoRecordId ?? null;
      if (page.length < DELETED_RUN_PAGE_SIZE) break;
    }

    if (backlog) {
      log.warn(
        { alert: "zoho_catalogue_deleted_backlog", runId, limit: DELETED_RUN_CHECK_LIMIT },
        "More print runs are missing from Zoho than one nightly pass confirms; the next passes confirm the rest",
      );
    }
  }

  private async recordDeleted(
    runId: string,
    gone: readonly string[],
    outcomes: readonly ZohoCatalogueOutcomeInput[],
  ): Promise<void> {
    await this.deps.ledger.markGone(MODE, "Print_Products", gone, this.now());
    await this.deps.report.record(runId, MODE, outcomes, this.now());
  }

  private checkCredits(): void {
    if (belowCreditFloor(this.deps.creditsRemaining(), this.deps.creditFloor)) {
      throw new CreditFloorReached();
    }
  }

  /** Confirms the token may read `Print_Products` before a pass spends anything else. */
  private async confirmScopes(): Promise<void> {
    const { reader, scopes, log } = this.deps;
    try {
      await reader.probePrintProducts();
      scopes?.recordGranted(PRINT_PRODUCTS_SCOPE);
    } catch (error) {
      const refusal =
        error instanceof CrmGatewayError
          ? classifyZohoAccessRefusal(error.status, JSON.stringify({ code: error.code }))
          : null;
      if (!refusal) throw error;
      if (scopes) scopes.recordRefused(PRINT_PRODUCTS_SCOPE, refusal, "catalogue_master");
      else {
        log.warn(
          {
            alert: "zoho_scope_missing",
            scope: PRINT_PRODUCTS_SCOPE,
            refusal,
            caller: "catalogue_master",
          },
          "Zoho refused Print_Products: the catalogue pass cannot run",
        );
      }
      throw new ScopeMissing();
    }
  }

  private async assessRun(
    run: CataloguePrintRun,
    pass: PassState,
  ): Promise<ZohoCatalogueOutcomeInput> {
    const { register, shop } = this.deps;
    const original = run.linkedOriginalArtwork
      ? await register.findByZohoProductId(run.linkedOriginalArtwork)
      : null;
    const printRow = await register.findByZohoProductId(run.id);
    const sourceOriginal = printRow?.sourceOriginalId
      ? await register.findById(printRow.sourceOriginalId)
      : null;
    const role = runRoleFromZoho(run.runRole);
    const listing =
      run.linkedOriginalArtwork && role
        ? await shop.listingFor({
            originalZohoId: run.linkedOriginalArtwork,
            role,
            printSize: run.printSize,
            printPaper: run.printPaper,
          })
        : null;
    const sales = listing ? await shop.sales(listing.artworkId) : NO_SALES;
    const siblings = run.linkedOriginalArtwork
      ? await this.siblingsOf(run.linkedOriginalArtwork, pass)
      : [];
    return assessPrintRun(run, {
      original: original?.kind === "original" ? original : null,
      printRow: printRow?.kind === "print" ? printRow : null,
      appliedOriginalZohoId: sourceOriginal?.zohoProductId ?? null,
      listing,
      sales,
      siblings,
      allowlisted: this.deps.allowlist.has(run.id),
    });
  }

  private async siblingsOf(originalId: string, pass: PassState): Promise<CatalogueSiblingRun[]> {
    const known = pass.siblings.get(originalId);
    if (known) return known;
    const runs = await this.deps.reader.runsOfOriginal(originalId);
    pass.siblings.set(originalId, runs);
    return runs;
  }

  /**
   * A run gone from Zoho: held when it has sales in LAX (nothing is deleted), else reported. Its
   * listing is found from what the ledger last read (original, role, size and paper), so a
   * companion run is judged on its own sales. Without that, the register's original's main run.
   */
  private async deletedRun(
    recordId: string,
    facts: ZohoCatalogueRecordFacts,
  ): Promise<ZohoCatalogueOutcomeInput> {
    const { register, shop } = this.deps;
    const printRow = await register.findByZohoProductId(recordId);
    const role = runRoleFromZoho(facts.runRole ?? null);
    let query: PrintRunListingQuery | null = null;
    let listingFrom: "last_read" | "register_main_run" | null = null;
    if (facts.originalZohoId && role) {
      query = {
        originalZohoId: facts.originalZohoId,
        role,
        printSize: facts.printSize ?? null,
        printPaper: facts.printPaper ?? null,
      };
      listingFrom = "last_read";
    } else if (printRow?.sourceOriginalId) {
      const original = await register.findById(printRow.sourceOriginalId);
      if (original?.zohoProductId) {
        query = {
          originalZohoId: original.zohoProductId,
          role: "main",
          printSize: null,
          printPaper: null,
        };
        listingFrom = "register_main_run";
      }
    }
    const listing = query ? await shop.listingFor(query) : null;
    const sales = listing ? await shop.sales(listing.artworkId) : NO_SALES;
    const sold = sales.allocated.COL + sales.allocated.ART + sales.allocated.LAX;
    const holds = deletedPrintRunHolds({ hasEditionsOrOrders: sold > 0 });
    return {
      module: "Print_Products",
      zohoRecordId: recordId,
      code: printRow?.stockCode ?? null,
      title: printRow?.title ?? listing?.title ?? null,
      outcome: holds.length > 0 ? "hold" : "skipped",
      reason: holds[0]?.reason ?? "not_found_in_zoho",
      holds: holds.map((h) => ({ ...h })),
      detail: {
        allowlisted: this.deps.allowlist.has(recordId),
        sold: sales.allocated,
        listingFrom,
        ...(holds.length > 0 ? { laxSyncIssue: laxSyncIssue(holds) } : {}),
      },
      zohoModifiedAt: null,
    };
  }

  private async assessOriginalRecord(
    product: CatalogueOriginal,
    pass: PassState,
  ): Promise<ZohoCatalogueOutcomeInput> {
    const { register } = this.deps;
    pass.registry ??= await this.deps.registry.read();
    const existing = await register.findByZohoProductId(product.id);
    if (existing && existing.kind !== "original") {
      // A print in Products (legacy LAX-PRI/PRT Product) is not an original of the catalogue.
      return {
        module: "Products",
        zohoRecordId: product.id,
        code: existing.stockCode,
        title: product.title,
        outcome: "skipped",
        reason: "not_an_original",
        holds: [],
        detail: {},
        zohoModifiedAt: product.modifiedAt,
      };
    }
    const holderOfStockCode: ArtworkRegisterEntry | null =
      existing && product.stockCode && product.stockCode !== existing.stockCode
        ? await register.findByStockCode(product.stockCode)
        : null;
    const registry = pass.registry;
    const artistCode = registryArtistCode(registry, product.artist?.id ?? null);
    if (!existing && artistCode && product.collectionCode) {
      const series: StockCodeSeries = {
        kind: "original",
        artist: artistCode,
        second: product.collectionCode,
      };
      const key = seriesKey(series);
      if (!pass.highest.has(key)) {
        pass.highest.set(key, await register.highestStockNumber(series));
      }
    }
    const result = assessOriginal(product, {
      existing,
      holderOfStockCode,
      registry,
      now: this.now(),
      highestIssued: (series) => {
        const key = seriesKey(series);
        const highest = pass.highest.get(key) ?? null;
        const pending = pass.pendingIssued.get(key) ?? 0;
        return highest === null && pending === 0 ? null : (highest ?? 0) + pending;
      },
    });
    if (result.outcome === "create" && result.code) {
      const parts = parseStockCode(result.code);
      if (parts) {
        const key = seriesKey({ kind: parts.kind, artist: parts.artist, second: parts.second });
        pass.pendingIssued.set(key, (pass.pendingIssued.get(key) ?? 0) + 1);
      }
    }
    return result;
  }

  /** Reconcile lag: the time since the last finished incremental check, alerted past an hour. */
  private async alertReconcileLag(): Promise<void> {
    const last = await this.deps.report.lastFinishedIncrementalAt(MODE);
    if (!last) return;
    const lagMs = this.now().getTime() - last.getTime();
    if (lagMs > RECONCILE_LAG_ALERT_MS) {
      this.deps.log.warn(
        { alert: "zoho_catalogue_reconcile_lag", lastIncrementalAt: last.toISOString(), lagMs },
        "Zoho catalogue incremental check has not finished for over an hour",
      );
    }
  }

  /** The pass's figures for the integration owner: holds, oldest hold, drift (nightly). */
  private async reportPass(
    kind: ZohoCatalogueRunKind,
    runId: string,
    status: ZohoCatalogueRunStatus,
  ): Promise<void> {
    const { report, log } = this.deps;
    // Counted in SQL, so a catalogue of any size is counted in full.
    const figures = await report.passFigures(runId);
    const holds = {
      Products: figures.byModule.Products.hold,
      Print_Products: figures.byModule.Print_Products.hold,
    };
    for (const module of MODULES) zohoCatalogueHoldsGauge.set({ module }, holds[module]);
    if (kind !== "nightly") {
      log.info({ runId, status, holds }, "zoho catalogue incremental check finished (dry run)");
      return;
    }
    const drift = {
      Products: figures.byModule.Products.update,
      Print_Products: figures.byModule.Print_Products.update,
    };
    for (const module of MODULES) zohoCatalogueDriftGauge.set({ module }, drift[module]);
    const oldestHoldAt = figures.oldestHoldAt;
    zohoCatalogueOldestHoldAgeGauge.set(
      oldestHoldAt ? Math.max(0, (this.now().getTime() - oldestHoldAt.getTime()) / 1000) : 0,
    );
    const attention = holds.Products + holds.Print_Products + drift.Products + drift.Print_Products;
    const fields = {
      alert: "zoho_catalogue_nightly",
      runId,
      status,
      mode: MODE,
      holds,
      oldestHoldAt: oldestHoldAt?.toISOString() ?? null,
      drift,
    };
    if (attention > 0 || status !== "finished") {
      log.warn(fields, "Zoho catalogue nightly pass (dry run): records would be held or differ");
    } else {
      log.info(fields, "Zoho catalogue nightly pass (dry run) finished with nothing to report");
    }
  }
}

/** True when a version at least as new as this one was already assessed. */
function isAssessed(assessed: Date | undefined, modifiedAt: Date | null): boolean {
  return !!assessed && !!modifiedAt && assessed.getTime() >= modifiedAt.getTime();
}

/** What the ledger keeps of a record read: the version assessed, and a run's identity facts. */
function seenRecord(
  module: ZohoCatalogueModule,
  record: CatalogueOriginal | CataloguePrintRun,
  assessed: boolean,
): ZohoCatalogueSeenRecord {
  const run = module === "Print_Products" ? (record as CataloguePrintRun) : null;
  return {
    module,
    zohoRecordId: record.id,
    assessedModifiedAt: assessed ? record.modifiedAt : null,
    facts: run
      ? {
          originalZohoId: run.linkedOriginalArtwork,
          runRole: run.runRole,
          printSize: run.printSize,
          printPaper: run.printPaper,
        }
      : {},
  };
}
