import {
  type ArtworkRegisterEntry,
  type CodeRegistry,
  type HoldWaitsFor,
  InventoryPeerRefusedError,
  PRINT_CATALOGUE_MASTER_IS_LAX,
  type StockCodeSeries,
  deletedPrintRunHolds,
  isBidItemType,
  itemTypeFromZoho,
  laxSyncIssue,
  makerSegment,
  objectCategoryCode,
  objectSeries,
  parseStockCode,
  runRoleFromZoho,
} from "@auction/artwork-register-contracts";
import type {
  IArtworkRegisterReader,
  IZohoCatalogueHoldStore,
  IZohoCatalogueRecordLock,
  IZohoCatalogueSyncRecordLedger,
  IZohoCatalogueSyncReport,
  IZohoCatalogueSyncWatermark,
  ZohoCatalogueEndedPass,
  ZohoCatalogueHoldCloser,
  ZohoCatalogueModule,
  ZohoCatalogueOutcomeInput,
  ZohoCatalogueRecordFacts,
  ZohoCatalogueRunKind,
  ZohoCatalogueRunStatus,
  ZohoCatalogueSeenRecord,
  ZohoCatalogueSyncMode,
} from "@auction/persistence/interfaces";
import type { Logger } from "pino";
import { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import { type ZohoScopeHealth, classifyZohoAccessRefusal } from "../zoho-scope-health.js";
import { type CatalogueBidProduct, assessBidItem, isBidItemRecord } from "./assess-bid-item.js";
import { assessOriginal, registryArtistCode } from "./assess-original.js";
import { assessPrintRun } from "./assess-print-run.js";
import type { CatalogueLiveApply, LiveRunContext } from "./catalogue-live-apply.js";
import type {
  CatalogueOriginal,
  CataloguePrintRun,
  CatalogueSiblingRun,
} from "./catalogue-records.js";
import {
  zohoCatalogueCreditFloorGauge,
  zohoCatalogueDriftGauge,
  zohoCatalogueFlagsOutOfOrderGauge,
  zohoCatalogueFullPassFailuresGauge,
  zohoCatalogueHoldsGauge,
  zohoCatalogueLastIncrementalGauge,
  zohoCatalogueOldestHoldAgeGauge,
} from "./catalogue-sync-metrics.js";
import { type CreditFloor, belowCreditFloor } from "./credit-floor.js";
import type { CodeRegistryReader } from "./drizzle-derived-code-registry.reader.js";
import { readPrintRunLaxContext } from "./print-run-lax-context.js";
import {
  NO_SALES,
  type PrintRunLaxFactsReader,
  type PrintRunListingQuery,
} from "./print-run-lax-facts.js";
import type { ZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

/**
 * `off` does nothing and never calls Zoho. `dry_run` reads Zoho and LAX and records what LAX
 * would do. `live` (the flip, PR 3b) applies what it decides, for every record when
 * `ZOHO_PRINT_CATALOGUE_ALLOWLIST` is empty, or only for the records on it (the canary): a record
 * off the list is still reported as a dry run ("would apply") and nothing is written for it.
 */
export type CatalogueSyncModeSetting = "off" | "dry_run" | "live";

/** The holds that wait for LAX state, re-checked by the 15-minute safety net (design 3.3). */
export const LAX_SIDE_WAITS: readonly HoldWaitsFor[] = [
  "basket_closed",
  "original_in_register",
  "reservation_done",
  "restricted_material_cleared",
];

/** Records re-checked per page when a LAX-side change asks for it. */
export const RECHECK_PAGE_SIZE = 100;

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

/**
 * After a full live pass fails or stops (credit floor, scope, a Zoho error) under the allow-list in
 * force, the 15-minute checks go back to incremental and the next full pass waits this long,
 * doubled for each further one in a row, up to `FULL_PASS_RETRY_MAX_MS`. The nightly pass still
 * runs as always, so a failure that keeps happening spends credits once a night and once per
 * backoff, not every 15 minutes.
 */
export const FULL_PASS_RETRY_BASE_MS = 60 * 60_000;
export const FULL_PASS_RETRY_MAX_MS = 8 * 60 * 60_000;

/** Full live passes failed or stopped in a row before `zoho_catalogue_full_pass_failing`. */
export const FULL_PASS_FAILURE_ALERT_AFTER = 2;

/**
 * A full pass still `running` this long after it started never ended (the worker died mid-run,
 * for example on OOM): it counts as failed, so a crash that repeats backs off and alerts too.
 */
export const FULL_PASS_ABANDONED_AFTER_MS = 2 * 60 * 60_000;

/** How many recent full passes are read to count the ones that failed in a row. */
export const FULL_PASS_HISTORY = 20;

/**
 * How long a record LAX Shop refused because the flags are out of order still holds the watermark,
 * counted from its Zoho Modified_Time. Within it a quick fix of the flags applies the record on the
 * next 15-minute check; after it the watermark moves on, so a weekend of misordered flags never
 * makes every check re-read a growing window of Zoho. The record is not lost: it is never marked
 * assessed, and the next full pass (the nightly one, or the retry after a pass that met refusals)
 * reads and applies it.
 */
export const FLAGS_OUT_OF_ORDER_HOLD_MS = 60 * 60_000;

/** How a full pass that counts as failed ended; `flags_out_of_order` finished but applied nothing. */
export type FullPassFailure =
  | Exclude<ZohoCatalogueRunStatus, "running" | "finished">
  | "flags_out_of_order";

/** Why the allow-list's full pass waits: the ones that failed in a row, and when it runs again. */
export type FullPassBackoff = {
  failures: number;
  lastStatus: FullPassFailure;
  lastAttemptAt: Date;
  retryAt: Date;
};

/**
 * The full passes that failed or stopped in a row under this allow-list, newest first, up to the
 * last one that finished (or one under another list). Null when none did.
 */
export function fullPassBackoff(
  passes: readonly ZohoCatalogueEndedPass[],
  fingerprint: string,
): FullPassBackoff | null {
  let failures = 0;
  for (const pass of passes) {
    if (fullPassCompleted(pass) || pass.detail.allowlist !== fingerprint) break;
    failures += 1;
  }
  const last = passes[0];
  if (failures === 0 || !last || fullPassCompleted(last)) return null;
  const delay = Math.min(FULL_PASS_RETRY_BASE_MS * 2 ** (failures - 1), FULL_PASS_RETRY_MAX_MS);
  return {
    failures,
    lastStatus: last.status === "finished" ? "flags_out_of_order" : last.status,
    lastAttemptAt: last.startedAt,
    retryAt: new Date(last.startedAt.getTime() + delay),
  };
}

/** Records LAX Shop refused in a pass because the flags were out of order, from its detail. */
export function flagsOutOfOrderIn(detail: Readonly<Record<string, unknown>> | null): number {
  const count = detail?.flagsOutOfOrder;
  return typeof count === "number" && count > 0 ? count : 0;
}

/**
 * A full pass that finished and applied what it read. One that finished while LAX Shop refused
 * records (flags out of order) did not apply them, so it counts as failed: the records are read
 * again by the next full pass, under the same backoff.
 */
function fullPassCompleted(pass: ZohoCatalogueEndedPass): boolean {
  return pass.status === "finished" && flagsOutOfOrderIn(pass.detail) === 0;
}

/** True when LAX Shop refused the live apply because it still masters the print catalogue. */
export function isFlagsOutOfOrder(error: unknown): boolean {
  return (
    error instanceof InventoryPeerRefusedError &&
    error.refusal.error === PRINT_CATALOGUE_MASTER_IS_LAX
  );
}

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
  /** Live mode only: carries a decision out for one record (register, LAX Shop, Zoho, holds). */
  live?: CatalogueLiveApply;
  /** Live mode only: one record applied at a time across notices, passes and re-checks. */
  lock?: IZohoCatalogueRecordLock;
  /** Live mode only: which records have holds waiting for a LAX-side change. */
  holds?: Pick<IZohoCatalogueHoldStore, "recordsWaitingFor" | "reconcile" | "openSummary">;
  /**
   * Bid items on Products (ZOHO_BID_ITEMS_MODE, PR 5). Absent or `off`: Products are originals, as
   * before. `dry_run`: Bid items are reported, never applied, even when the catalogue is live.
   * `live`: applied with the catalogue's lock and holds (the catalogue must be live too).
   */
  bidItems?: {
    mode: "off" | "dry_run" | "live";
    /** True once a LAX Bid lot was made for the register record (`Item_Type` is then fixed). */
    lotCreatedFor(registerId: string): Promise<boolean>;
  };
};

export type CatalogueRunResult =
  | { ran: false; reason: "mode_off" | "no_watermark_yet" }
  | { ran: true; runId: string; status: Exclude<ZohoCatalogueRunStatus, "running"> };

const MODULES: readonly ZohoCatalogueModule[] = ["Products", "Print_Products"];

class CreditFloorReached extends Error {}

/** One record's result in a pass: the outcome, the mode it was decided in, and whether it is done. */
type RecordResult = {
  outcome: ZohoCatalogueOutcomeInput;
  mode: ZohoCatalogueSyncMode;
  /** False when the record must be read again (busy elsewhere, or the apply failed). */
  settled: boolean;
  /** LAX Shop refused it because the flags are out of order: holds the watermark only briefly. */
  flagsOutOfOrder?: boolean;
};
class ScopeMissing extends Error {}

/** One pass's running state: what it read and the numbers it would issue so far. */
type PassState = {
  read: Record<ZohoCatalogueModule, number>;
  registry: CodeRegistry | null;
  /** Per series, how many codes this pass would already issue after the highest issued. */
  pendingIssued: Map<string, number>;
  highest: Map<string, number | null>;
  siblings: Map<string, CatalogueSiblingRun[]>;
  /** Records LAX Shop refused because it still masters the print catalogue (flags out of order). */
  flagsOutOfOrder: number;
};

function newPass(): PassState {
  return {
    flagsOutOfOrder: 0,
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

  /** The mode the pass records itself, its watermarks and its ledger in. */
  private readonly passMode: ZohoCatalogueSyncMode;

  constructor(private readonly deps: CatalogueSyncDeps) {
    this.now = deps.now ?? (() => new Date());
    this.passMode = deps.mode === "live" ? "live" : "dry_run";
    if (deps.mode === "live" && (!deps.live || !deps.lock || !deps.holds)) {
      throw new Error(
        "zoho catalogue live mode needs the live apply, the record lock and the hold store",
      );
    }
  }

  /**
   * The module's watermark. A live sync's first check starts from where the dry run reached (4.3
   * step 8 ran it in full), so switching to live never waits for the night.
   */
  private async watermarkOf(module: ZohoCatalogueModule): Promise<Date | null> {
    const own = await this.deps.watermark.get(module, this.passMode);
    if (own || this.passMode === "dry_run") return own;
    return this.deps.watermark.get(module, "dry_run");
  }

  /**
   * Whether the record's version counts as assessed in the pass's ledger: a dry run always; live,
   * only a record applied live (one off the allow-list is read again once it is on it).
   */
  private assessedIn(result: RecordResult): boolean {
    return result.settled && result.mode === this.passMode;
  }

  /** Live for this record: live mode, and the allow-list is empty or names it. */
  private isLive(recordId: string): boolean {
    if (this.deps.mode !== "live") return false;
    return this.deps.allowlist.size === 0 || this.deps.allowlist.has(recordId);
  }

  /** Records results, each under the mode it was decided in. */
  private async recordResults(runId: string, results: readonly RecordResult[]): Promise<void> {
    for (const mode of ["dry_run", "live"] as const) {
      const outcomes = results.filter((r) => r.mode === mode).map((r) => r.outcome);
      if (outcomes.length > 0) await this.deps.report.record(runId, mode, outcomes, this.now());
    }
  }

  /**
   * Decides (and, live, applies) one print run. Live, the record is assessed and applied under its
   * lock, so a notice, a pass and a re-check never apply it at once; a record held elsewhere is left
   * for the next pass. A failed apply is reported and the record read again by the next pass.
   */
  private async processRun(
    run: CataloguePrintRun,
    pass: PassState,
    closedBy: ZohoCatalogueHoldCloser,
  ): Promise<RecordResult> {
    if (!this.isLive(run.id)) {
      return { outcome: await this.assessRun(run, pass), mode: "dry_run", settled: true };
    }
    const { live, lock } = this.deps as Required<Pick<CatalogueSyncDeps, "live" | "lock">>;
    try {
      const locked = await lock.tryWithRecordLock("Print_Products", run.id, async () => {
        const newer = await this.newerVersionApplied("Print_Products", run);
        if (newer) return newer;
        const { outcome, ctx } = await this.assessRunWithContext(run, pass);
        return live.applyRun(run, outcome, ctx, closedBy);
      });
      if (!locked.acquired) return this.busy("Print_Products", run);
      return { outcome: locked.value, mode: "live", settled: true };
    } catch (error) {
      return this.failed("Print_Products", run, error, pass);
    }
  }

  private async processOriginal(
    product: CatalogueOriginal,
    pass: PassState,
    closedBy: ZohoCatalogueHoldCloser,
  ): Promise<RecordResult> {
    if (!this.isLive(product.id) || (await this.bidItemShadowed(product))) {
      return {
        outcome: await this.assessOriginalRecord(product, pass),
        mode: "dry_run",
        settled: true,
      };
    }
    const { live, lock, register } = this.deps as Required<
      Pick<CatalogueSyncDeps, "live" | "lock" | "register">
    >;
    try {
      const locked = await lock.tryWithRecordLock("Products", product.id, async () => {
        const newer = await this.newerVersionApplied("Products", product);
        if (newer) return newer;
        const outcome = await this.assessOriginalRecord(product, pass);
        const existing = await register.findByZohoProductId(product.id);
        if (isBidItemRecord(product, existing)) {
          return live.applyBidItem(product, outcome, { existing }, closedBy);
        }
        pass.registry ??= await this.deps.registry.read();
        const artistCode = registryArtistCode(pass.registry, product.artist?.id ?? null);
        return live.applyOriginal(
          product,
          outcome,
          { existing: existing?.kind === "original" ? existing : null, artistCode },
          closedBy,
        );
      });
      if (!locked.acquired) return this.busy("Products", product);
      return { outcome: locked.value, mode: "live", settled: true };
    } catch (error) {
      return this.failed("Products", product, error, pass);
    }
  }

  /**
   * A Bid item while ZOHO_BID_ITEMS_MODE is not live: reported as a dry run, never applied, even
   * when the catalogue sync is live for originals and runs.
   */
  private async bidItemShadowed(product: CatalogueOriginal): Promise<boolean> {
    if (!product.bid || this.deps.bidItems?.mode === "live") return false;
    const existing = await this.deps.register.findByZohoProductId(product.id);
    return isBidItemRecord(product, existing);
  }

  /** The highest number issued in a series, read once per pass, plus what the pass would issue. */
  private async highestIssuedIn(pass: PassState, series: StockCodeSeries): Promise<void> {
    const key = seriesKey(series);
    if (!pass.highest.has(key)) {
      pass.highest.set(key, await this.deps.register.highestStockNumber(series));
    }
  }

  private pendingHighest(pass: PassState): (series: StockCodeSeries) => number | null {
    return (series) => {
      const key = seriesKey(series);
      const highest = pass.highest.get(key) ?? null;
      const pending = pass.pendingIssued.get(key) ?? 0;
      return highest === null && pending === 0 ? null : (highest ?? 0) + pending;
    };
  }

  private countIssued(pass: PassState, result: ZohoCatalogueOutcomeInput): void {
    if (result.outcome !== "create" || !result.code) return;
    const parts = parseStockCode(result.code);
    if (!parts) return;
    const key = seriesKey({ kind: parts.kind, artist: parts.artist, second: parts.second });
    pass.pendingIssued.set(key, (pass.pendingIssued.get(key) ?? 0) + 1);
  }

  /** A Bid item (PR 5): its holds, and the code LAX would issue or the fields it would update. */
  private async assessBidItemRecord(
    product: CatalogueBidProduct,
    pass: PassState,
    existing: ArtworkRegisterEntry | null,
  ): Promise<ZohoCatalogueOutcomeInput> {
    pass.registry ??= await this.deps.registry.read();
    const type = itemTypeFromZoho(product.bid.itemType);
    if (!existing && type !== null && isBidItemType(type)) {
      await this.highestIssuedIn(
        pass,
        objectSeries({
          category: objectCategoryCode(type),
          maker: makerSegment(product.bid.makerCode),
        }),
      );
    }
    const lotCreated =
      existing !== null && (await this.deps.bidItems?.lotCreatedFor(existing.id)) === true;
    const result = assessBidItem(product, {
      existing,
      registry: pass.registry,
      lotCreated,
      now: this.now(),
      highestIssued: this.pendingHighest(pass),
    });
    this.countIssued(pass, result);
    return result;
  }

  /**
   * Under the record's lock: a `stale` outcome when the ledger already has a newer version of this
   * record as applied live (a notice applied it after this pass read its page), else null. A pass
   * never applies an older Zoho version over a newer one; the newer one is what LAX keeps. Settled,
   * so the watermark moves on; the ledger keeps the newer version (it never goes back).
   */
  private async newerVersionApplied(
    module: ZohoCatalogueModule,
    record: CatalogueOriginal | CataloguePrintRun,
  ): Promise<ZohoCatalogueOutcomeInput | null> {
    if (!record.modifiedAt) return null;
    const versions = await this.deps.ledger.assessedVersions(this.passMode, module, [record.id]);
    const applied = versions.get(record.id);
    if (!applied || applied.getTime() <= record.modifiedAt.getTime()) return null;
    return {
      module,
      zohoRecordId: record.id,
      code: null,
      title: "title" in record ? record.title : record.name,
      outcome: "stale",
      reason: "newer_version_applied",
      holds: [],
      detail: {
        readModifiedAt: record.modifiedAt.toISOString(),
        appliedModifiedAt: applied.toISOString(),
      },
      zohoModifiedAt: record.modifiedAt,
    };
  }

  private busy(
    module: ZohoCatalogueModule,
    record: CatalogueOriginal | CataloguePrintRun,
  ): RecordResult {
    return {
      outcome: {
        module,
        zohoRecordId: record.id,
        code: null,
        title: "title" in record ? record.title : record.name,
        outcome: "skipped",
        reason: "record_busy",
        holds: [],
        detail: {},
        zohoModifiedAt: record.modifiedAt,
      },
      mode: "live",
      settled: false,
    };
  }

  private failed(
    module: ZohoCatalogueModule,
    record: CatalogueOriginal | CataloguePrintRun,
    error: unknown,
    pass: PassState,
  ): RecordResult {
    const message = error instanceof Error ? error.message : String(error);
    const outOfOrder = isFlagsOutOfOrder(error);
    if (outOfOrder) {
      // One alert per pass (`zoho_catalogue_flags_out_of_order`), not one per record.
      pass.flagsOutOfOrder += 1;
      this.deps.log.debug(
        { module, recordId: record.id },
        "Zoho catalogue record not applied: LAX Shop still masters the print catalogue",
      );
    } else {
      this.deps.log.warn(
        { alert: "zoho_catalogue_apply_failed", module, recordId: record.id, error: message },
        "Zoho catalogue record not applied; the next pass reads it again",
      );
    }
    return {
      outcome: {
        module,
        zohoRecordId: record.id,
        code: null,
        title: "title" in record ? record.title : record.name,
        outcome: "skipped",
        reason: "apply_failed",
        holds: [],
        detail: {
          error: message,
          ...(outOfOrder ? { refusal: PRINT_CATALOGUE_MASTER_IS_LAX } : {}),
        },
        zohoModifiedAt: record.modifiedAt,
      },
      mode: "live",
      settled: false,
      ...(outOfOrder ? { flagsOutOfOrder: true } : {}),
    };
  }

  /**
   * The LAX-side re-check (design 3.3): every record with an open hold waiting for one of these
   * LAX changes (optionally only those scoped to one original) is read from Zoho again and
   * re-applied, without a Zoho edit. A hold the re-check no longer finds closes as `recheck_lax`.
   */
  async recheckWaiting(input: {
    waitsFor: readonly HoldWaitsFor[];
    scopeRef?: string | null;
    runId?: string;
  }): Promise<{ rechecked: number; flagsOutOfOrder: number }> {
    if (this.deps.mode !== "live" || !this.deps.holds) return { rechecked: 0, flagsOutOfOrder: 0 };
    const runId = input.runId ?? `recheck:${input.waitsFor.join("+")}:${this.now().toISOString()}`;
    let rechecked = 0;
    let flagsOutOfOrder = 0;
    let afterRecordId: string | null = null;
    for (;;) {
      const page = await this.deps.holds.recordsWaitingFor({
        waitsFor: input.waitsFor,
        scopeRef: input.scopeRef ?? null,
        afterRecordId,
        limit: RECHECK_PAGE_SIZE,
      });
      const results: RecordResult[] = [];
      for (const record of page) {
        const pass = newPass();
        if (record.module === "Print_Products") {
          const run = await this.deps.reader.fetchPrintRun(record.zohoRecordId);
          if (run) results.push(await this.processRun(run, pass, "recheck_lax"));
        } else {
          const product = await this.deps.reader.fetchOriginal(record.zohoRecordId);
          if (product) results.push(await this.processOriginal(product, pass, "recheck_lax"));
        }
        flagsOutOfOrder += pass.flagsOutOfOrder;
        rechecked += 1;
      }
      await this.recordResults(runId, results);
      afterRecordId = page.at(-1)?.zohoRecordId ?? null;
      if (page.length < RECHECK_PAGE_SIZE) break;
    }
    // Inside a pass the pass alerts once for all; a re-check job on its own alerts here.
    if (!input.runId) this.alertFlagsOutOfOrder(runId, flagsOutOfOrder);
    return { rechecked, flagsOutOfOrder };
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
      const known = await this.deps.ledger.find(this.passMode, "Print_Products", input.recordId);
      const result = await this.deletedRun(input.recordId, known?.facts ?? {});
      await this.deps.report.record(
        `notice:${input.eventKey}`,
        this.passMode,
        [result],
        this.now(),
      );
      return;
    }
    if (await this.alreadyAssessed("Print_Products", run)) return;
    const pass = newPass();
    const result = await this.processRun(run, pass, "recheck_zoho");
    await this.recordResults(`notice:${input.eventKey}`, [result]);
    this.alertFlagsOutOfOrder(`notice:${input.eventKey}`, pass.flagsOutOfOrder);
    await this.deps.ledger.markSeen(
      this.passMode,
      [seenRecord("Print_Products", run, this.assessedIn(result))],
      this.now(),
    );
  }

  /** True when this version of the record (id and Modified_Time) was already assessed. */
  private async alreadyAssessed(
    module: ZohoCatalogueModule,
    record: CatalogueOriginal | CataloguePrintRun,
  ): Promise<boolean> {
    if (!record.modifiedAt) return false;
    const versions = await this.deps.ledger.assessedVersions(this.passMode, module, [record.id]);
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
    const pass = newPass();
    const result = await this.processOriginal(product, pass, "recheck_zoho");
    await this.recordResults(`notice:${input.eventKey}`, [result]);
    this.alertFlagsOutOfOrder(`notice:${input.eventKey}`, pass.flagsOutOfOrder);
    await this.deps.ledger.markSeen(
      this.passMode,
      [seenRecord("Products", product, this.assessedIn(result))],
      this.now(),
    );
  }

  /**
   * Sets the reconcile-lag gauge from the last finished incremental check, so a restart does not
   * read as an hour of lag until the next check finishes.
   */
  async seedGauges(): Promise<void> {
    if (this.deps.mode === "off") return;
    const last = await this.deps.report.lastFinishedIncrementalAt(this.passMode);
    if (last) zohoCatalogueLastIncrementalGauge.set(last.getTime() / 1000);
  }

  /**
   * Every 15 minutes: per module, the records changed after its watermark. Waits for the first
   * nightly pass to set the watermarks, so the first full read runs at night (design 2.5).
   */
  async runIncremental(): Promise<CatalogueRunResult> {
    if (this.deps.mode === "off") return { ran: false, reason: "mode_off" };
    const since = new Map<ZohoCatalogueModule, Date | null>();
    for (const module of MODULES) since.set(module, await this.watermarkOf(module));
    if (MODULES.some((m) => since.get(m) === null)) {
      this.deps.log.info({}, "zoho catalogue incremental check waits for the first nightly pass");
      return { ran: false, reason: "no_watermark_yet" };
    }
    await this.alertReconcileLag();
    const startedAt = this.now();
    let pending: FullPassBackoff | null = null;
    if (await this.fullPassNeeded()) {
      const fingerprint = allowlistFingerprint(this.deps.allowlist);
      pending = await this.fullPassBackoffNow();
      if (!pending || startedAt.getTime() >= pending.retryAt.getTime()) {
        this.deps.log.info(
          { allowlist: fingerprint, failuresInARow: pending?.failures ?? 0 },
          "zoho catalogue allow-list changed since the last full live pass: running a full pass now",
        );
        return this.runFullPass(`full:live:${startedAt.toISOString().slice(0, 16)}`, startedAt);
      }
      // The last full pass failed or stopped: incremental until the backoff ends or the night.
      this.deps.log.info(
        {
          allowlist: fingerprint,
          failuresInARow: pending.failures,
          lastStatus: pending.lastStatus,
          retryAt: pending.retryAt.toISOString(),
        },
        "zoho catalogue full pass for the allow-list waits after a failed one: running incremental",
      );
    } else if (this.deps.mode === "live") {
      // Failed nightly passes under an unchanged list still count; only a full pass that
      // finished zeroes the gauge.
      await this.fullPassBackoffNow();
    }
    const runId = `incremental:${this.passMode}:${startedAt.toISOString().slice(0, 16)}`;
    return this.runPass("incremental", runId, startedAt, since, pending);
  }

  /** The full live passes that failed or stopped in a row under the allow-list in force. */
  private async fullPassBackoffNow(): Promise<FullPassBackoff | null> {
    const abandonedBefore = new Date(this.now().getTime() - FULL_PASS_ABANDONED_AFTER_MS);
    const passes = await this.deps.report.recentFullPasses(
      "live",
      FULL_PASS_HISTORY,
      abandonedBefore,
    );
    const pending = fullPassBackoff(passes, allowlistFingerprint(this.deps.allowlist));
    zohoCatalogueFullPassFailuresGauge.set(pending?.failures ?? 0);
    return pending;
  }

  /** After a full live pass that did not finish: counts the failures in a row and alerts from 2. */
  private async afterFullPassNotFinished(runId: string): Promise<void> {
    const pending = await this.fullPassBackoffNow();
    if (!pending || pending.failures < FULL_PASS_FAILURE_ALERT_AFTER) return;
    this.deps.log.warn(
      {
        alert: "zoho_catalogue_full_pass_failing",
        runId,
        failuresInARow: pending.failures,
        lastStatus: pending.lastStatus,
        allowlist: allowlistFingerprint(this.deps.allowlist),
        nextFullPassAt: pending.retryAt.toISOString(),
      },
      "Zoho catalogue full live pass failed or stopped again; the 15-minute checks stay incremental until the next attempt",
    );
  }

  /** One alert for the records LAX Shop refused because the flags are out of order. */
  private alertFlagsOutOfOrder(runId: string, count: number): void {
    if (count === 0) return;
    this.deps.log.warn(
      { alert: "zoho_catalogue_flags_out_of_order", runId, records: count },
      "Zoho catalogue sync is live but LAX Shop still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax): nothing was applied; set PRINT_CATALOGUE_MASTER=zoho on shop-api (cut-over step 3) or ZOHO_PRINT_CATALOGUE_MODE back to dry_run",
    );
  }

  /** 02:30 London: every record of both modules (full sweep, drift count, alerts). */
  async runNightly(): Promise<CatalogueRunResult> {
    if (this.deps.mode === "off") return { ran: false, reason: "mode_off" };
    await this.alertReconcileLag();
    const startedAt = this.now();
    const runId = `nightly:${this.passMode}:${startedAt.toISOString().slice(0, 10)}`;
    return this.runFullPass(runId, startedAt);
  }

  private runFullPass(runId: string, startedAt: Date): Promise<CatalogueRunResult> {
    const since = new Map<ZohoCatalogueModule, Date | null>(MODULES.map((m) => [m, null]));
    return this.runPass("nightly", runId, startedAt, since);
  }

  /**
   * Live only: true when no full pass has finished live under the allow-list in force (the canary
   * list was changed or cleared, or live was just switched on). Off-list records were decided as a
   * dry run while the watermark moved past them, so the incremental check would never read them
   * again until the night; a full pass now applies them (design 4.3 step 10).
   */
  private async fullPassNeeded(): Promise<boolean> {
    if (this.deps.mode !== "live") return false;
    const last = await this.deps.report.lastFinishedFullPassDetail("live");
    // The last full pass met refusals (flags out of order): its records wait for the next one.
    if (flagsOutOfOrderIn(last) > 0) return true;
    return last?.allowlist !== allowlistFingerprint(this.deps.allowlist);
  }

  private async runPass(
    kind: ZohoCatalogueRunKind,
    runId: string,
    startedAt: Date,
    since: ReadonlyMap<ZohoCatalogueModule, Date | null>,
    fullPassPending: FullPassBackoff | null = null,
  ): Promise<CatalogueRunResult> {
    const { report, log } = this.deps;
    await report.startRun({
      runId,
      kind,
      mode: this.passMode,
      startedAt,
      // Kept from the start, so a pass that never ends is still counted under its list.
      ...(this.deps.mode === "live"
        ? { detail: { allowlist: allowlistFingerprint(this.deps.allowlist) } }
        : {}),
    });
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
      // The safety net of the LAX-side re-check hook (3.3): holds waiting for LAX state.
      if (this.deps.mode === "live") {
        this.checkCredits();
        const recheck = await this.recheckWaiting({ waitsFor: LAX_SIDE_WAITS, runId });
        pass.flagsOutOfOrder += recheck.flagsOutOfOrder;
      }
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
        // The allow-list the pass ran under; a full pass that finished live under another list
        // (or none) makes the next incremental check a full pass.
        ...(this.deps.mode === "live"
          ? { allowlist: allowlistFingerprint(this.deps.allowlist) }
          : {}),
        ...(error ? { error } : {}),
        // Records LAX Shop refused: the worker is live but shop-api is still on lax.
        ...(pass.flagsOutOfOrder > 0 ? { flagsOutOfOrder: pass.flagsOutOfOrder } : {}),
        // The allow-list's full pass waits after a failed one; this check ran incremental.
        ...(fullPassPending
          ? {
              fullPassPending: {
                failures: fullPassPending.failures,
                lastStatus: fullPassPending.lastStatus,
                retryAt: fullPassPending.retryAt.toISOString(),
              },
            }
          : {}),
      },
    });
    zohoCatalogueCreditFloorGauge.set(status === "stopped_credit_floor" ? 1 : 0);
    if (this.deps.mode === "live") {
      zohoCatalogueFlagsOutOfOrderGauge.set(pass.flagsOutOfOrder);
      this.alertFlagsOutOfOrder(runId, pass.flagsOutOfOrder);
      if (kind === "nightly") {
        if (status === "finished" && pass.flagsOutOfOrder === 0) {
          zohoCatalogueFullPassFailuresGauge.set(0);
        } else {
          await this.afterFullPassNotFinished(runId);
        }
      }
    }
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
    const { reader, watermark, ledger } = this.deps;
    const from = since ? new Date(since.getTime() - CATALOGUE_WATERMARK_OVERLAP_MS) : null;
    let newest: Date | null = null;
    let unsettled: Date | null = null;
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
                this.passMode,
                module,
                page.map((r) => r.id),
              )
            : new Map<string, Date>();
        const results: RecordResult[] = [];
        const seen: ZohoCatalogueSeenRecord[] = [];
        for (const record of page) {
          const repeat = isAssessed(assessed.get(record.id), record.modifiedAt);
          if (!repeat) {
            const result =
              module === "Products"
                ? await this.processOriginal(record as CatalogueOriginal, pass, "recheck_zoho")
                : await this.processRun(record as CataloguePrintRun, pass, "recheck_zoho");
            results.push(result);
            if (!result.settled && record.modifiedAt && this.holdsWatermark(result, record)) {
              // The watermark never passes a record that must be read again.
              if (!unsettled || record.modifiedAt < unsettled) unsettled = record.modifiedAt;
            }
            seen.push(seenRecord(module, record, this.assessedIn(result)));
          } else {
            seen.push(seenRecord(module, record, false));
          }
        }
        await this.recordResults(runId, results);
        await ledger.markSeen(this.passMode, seen, this.now());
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
      let to: Date | null = newest;
      if (to && unsettled && unsettled <= to) to = new Date(unsettled.getTime() - 1);
      if (to && (!since || to > since)) {
        await watermark.advance(module, this.passMode, to, this.now());
      }
    }
  }

  /**
   * Whether a record that must be read again keeps the watermark before it. A busy record or a
   * failed apply always does. A flags-out-of-order refusal does for `FLAGS_OUT_OF_ORDER_HOLD_MS`
   * after its Zoho edit, then lets the watermark move on: the next full pass applies it.
   */
  private holdsWatermark(result: RecordResult, record: { modifiedAt: Date | null }): boolean {
    if (!result.flagsOutOfOrder || !record.modifiedAt) return true;
    return this.now().getTime() - record.modifiedAt.getTime() < FLAGS_OUT_OF_ORDER_HOLD_MS;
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
      const page = await ledger.notSeenSince(this.passMode, "Print_Products", startedAt, {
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
            await ledger.markSeen(
              this.passMode,
              [seenRecord("Print_Products", still, false)],
              this.now(),
            );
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
      const page = await ledger.notSeenSince(this.passMode, "Print_Products", startedAt, {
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
      await report.record(runId, this.passMode, held, this.now());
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
    await this.deps.ledger.markGone(this.passMode, "Print_Products", gone, this.now());
    await this.deps.report.record(runId, this.passMode, outcomes, this.now());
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
    return (await this.assessRunWithContext(run, pass)).outcome;
  }

  /** The assessment of a run, with what LAX holds for it (the live apply carries it on). */
  private async assessRunWithContext(
    run: CataloguePrintRun,
    pass: PassState,
  ): Promise<{ outcome: ZohoCatalogueOutcomeInput; ctx: LiveRunContext }> {
    const siblings = run.linkedOriginalArtwork
      ? await this.siblingsOf(run.linkedOriginalArtwork, pass)
      : [];
    const { assess, live: ctx } = await readPrintRunLaxContext(run, this.deps, {
      siblings,
      allowlisted: this.deps.allowlist.has(run.id),
    });
    const outcome = assessPrintRun(run, assess);
    return { outcome, ctx };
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
    if (this.isLive(recordId) && this.deps.holds) {
      // Live, the hold is stored (nothing is deleted in LAX); earlier holds on the run close.
      await this.deps.holds.reconcile({
        module: "Print_Products",
        zohoRecordId: recordId,
        holds,
        scopeRef: null,
        zohoModifiedAt: null,
        closedBy: "record_gone",
        at: this.now(),
      });
    }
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
    if (isBidItemRecord(product, existing)) {
      return this.assessBidItemRecord(product, pass, existing);
    }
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
      await this.highestIssuedIn(pass, {
        kind: "original",
        artist: artistCode,
        second: product.collectionCode,
      });
    }
    const result = assessOriginal(product, {
      existing,
      holderOfStockCode,
      registry,
      now: this.now(),
      highestIssued: this.pendingHighest(pass),
    });
    this.countIssued(pass, result);
    return result;
  }

  /** Reconcile lag: the time since the last finished incremental check, alerted past an hour. */
  private async alertReconcileLag(): Promise<void> {
    const last = await this.deps.report.lastFinishedIncrementalAt(this.passMode);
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
      mode: this.passMode,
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

/** The allow-list as the pass records it: sorted ids, comma-joined ("" means every record). */
export function allowlistFingerprint(allowlist: ReadonlySet<string>): string {
  return [...allowlist].sort().join(",");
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
