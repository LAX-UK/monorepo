/**
 * The inbound catalogue sync of the Zoho catalogue-master design: originals on Zoho `Products`
 * and print runs on `Print_Products`. Until the flip it only runs as a dry run, so these are its
 * report and its bookkeeping, never the catalogue itself.
 */
export type ZohoCatalogueSyncMode = "dry_run" | "live";
export type ZohoCatalogueModule = "Products" | "Print_Products";

export type ZohoCatalogueOutcomeKind =
  | "create"
  | "update"
  | "unchanged"
  | "hold"
  | "skipped"
  | "stale";

export type ZohoCatalogueRunKind = "incremental" | "nightly";
export type ZohoCatalogueRunStatus =
  | "running"
  | "finished"
  | "stopped_credit_floor"
  | "scope_missing"
  | "failed";

/** One hold as the report keeps it (the shape of `CatalogueHold`, as plain data). */
export type ZohoCatalogueHoldRow = {
  field: string;
  reason: string;
  zohoValue: unknown;
  laxValue: unknown;
  waitsFor: string;
  message: string;
};

/** The result for one Zoho record in one pass or notice. */
export type ZohoCatalogueOutcomeInput = {
  module: ZohoCatalogueModule;
  zohoRecordId: string;
  /** The code the record has, or the one LAX would issue (stock code, or `LAX_Run_Ref`). */
  code: string | null;
  title: string | null;
  outcome: ZohoCatalogueOutcomeKind;
  /** Why a record was skipped or held (the first reason), or what a create would issue. */
  reason: string | null;
  holds: readonly ZohoCatalogueHoldRow[];
  /** What would change and what LAX would issue, as plain data for the report. */
  detail: Record<string, unknown>;
  zohoModifiedAt: Date | null;
};

export type ZohoCatalogueOutcome = ZohoCatalogueOutcomeInput & {
  id: string;
  runId: string;
  mode: ZohoCatalogueSyncMode;
  recordedAt: Date;
};

export type ZohoCatalogueSummary = Record<ZohoCatalogueOutcomeKind, number>;

/** How far the incremental check has read, per module and mode. */
export interface IZohoCatalogueSyncWatermark {
  get(module: ZohoCatalogueModule, mode: ZohoCatalogueSyncMode): Promise<Date | null>;
  /** Moves the watermark forward; an earlier time never moves it back. */
  advance(
    module: ZohoCatalogueModule,
    mode: ZohoCatalogueSyncMode,
    to: Date,
    now: Date,
  ): Promise<void>;
}

export type ZohoCatalogueRunStart = {
  runId: string;
  kind: ZohoCatalogueRunKind;
  mode: ZohoCatalogueSyncMode;
  startedAt: Date;
  /**
   * What is known when the pass starts (the live sync's allow-list), so a pass that never ends
   * (the worker died) can still be counted under its list. `finishRun` replaces it.
   */
  detail?: Record<string, unknown>;
};

export type ZohoCatalogueRunEnd = {
  status: Exclude<ZohoCatalogueRunStatus, "running">;
  finishedAt: Date;
  readProducts: number;
  readPrintProducts: number;
  creditsRemaining: number | null;
  detail: Record<string, unknown>;
};

/** The report of what a pass or a notice would do. Writes only the sync's own tables. */
export interface IZohoCatalogueSyncReport {
  /** Records results; recording the same record in the same run again replaces it. */
  record(
    runId: string,
    mode: ZohoCatalogueSyncMode,
    outcomes: readonly ZohoCatalogueOutcomeInput[],
    now: Date,
  ): Promise<void>;
  summarise(runId: string): Promise<ZohoCatalogueSummary>;
  listForRun(runId: string, limit: number): Promise<ZohoCatalogueOutcome[]>;
  /** Starts a pass; starting the same run again resets it to running. */
  startRun(run: ZohoCatalogueRunStart): Promise<void>;
  finishRun(runId: string, end: ZohoCatalogueRunEnd): Promise<void>;
  /** When the last incremental pass that finished started, or null before any. */
  lastFinishedIncrementalAt(mode: ZohoCatalogueSyncMode): Promise<Date | null>;
  /**
   * The detail of the newest full (nightly) pass that finished in this mode, or null before any.
   * The live sync keeps the allow-list it ran under there, so a changed list starts a full pass.
   */
  lastFinishedFullPassDetail(mode: ZohoCatalogueSyncMode): Promise<Record<string, unknown> | null>;
  /**
   * The newest full (nightly) passes that ended in this mode, newest first, at most `limit`. The
   * live sync counts the full passes that failed or stopped in a row under the allow-list in force,
   * and backs off before running another one. A pass still `running` that started before
   * `abandonedBefore` never ended (its worker died, for example on OOM): it is listed as `failed`
   * with `detail.abandoned: true`. One that started later is still running and is not listed.
   */
  recentFullPasses(
    mode: ZohoCatalogueSyncMode,
    limit: number,
    abandonedBefore: Date,
  ): Promise<ZohoCatalogueEndedPass[]>;
  /** A pass's outcomes counted per module in SQL (uncapped), and its oldest held record. */
  passFigures(runId: string): Promise<ZohoCataloguePassFigures>;
  /**
   * Deletes results and passes past retention, in bounded batches. The newest pass of each kind
   * and its results are always kept, so Last check never loses what it shows.
   */
  purgeExpired(policy: ZohoCatalogueRetention): Promise<{ outcomes: number; runs: number }>;
}

/** A full pass that ended: how, when it started, and the detail it recorded. */
export type ZohoCatalogueEndedPass = {
  runId: string;
  status: Exclude<ZohoCatalogueRunStatus, "running">;
  startedAt: Date;
  detail: Record<string, unknown>;
};

export type ZohoCataloguePassFigures = {
  byModule: Record<ZohoCatalogueModule, ZohoCatalogueSummary>;
  oldestHoldAt: Date | null;
};

export type ZohoCatalogueRetention = {
  /** Results recorded before this are deleted (passes and notices alike). */
  outcomesBefore: Date;
  /** Passes started before this are deleted. */
  runsBefore: Date;
  batchSize: number;
  maxBatches: number;
};

/** What a deleted print run needs to be judged once Zoho no longer has it. */
export type ZohoCatalogueRecordFacts = {
  originalZohoId?: string | null;
  runRole?: string | null;
  printSize?: string | null;
  printPaper?: string | null;
};

/** One record a pass or notice read from Zoho. */
export type ZohoCatalogueSeenRecord = {
  module: ZohoCatalogueModule;
  zohoRecordId: string;
  /** The Modified_Time assessed; null when the record was read but not assessed. */
  assessedModifiedAt: Date | null;
  facts: ZohoCatalogueRecordFacts;
};

export type ZohoCatalogueUnseenPage = {
  /** true: records already marked gone; false: records not yet confirmed gone. */
  gone: boolean;
  /** The last id of the previous page, or null for the first page. */
  afterId: string | null;
  limit: number;
};

export type ZohoCatalogueUnseenRecord = {
  zohoRecordId: string;
  facts: ZohoCatalogueRecordFacts;
  goneAt: Date | null;
};

/**
 * The ledger of Zoho records the sync has read, one row per record. It makes each record's
 * assessment idempotent per Modified_Time across passes and notices, and lets the nightly pass
 * find records deleted in Zoho by comparing what it read with what it read before.
 */
export interface IZohoCatalogueSyncRecordLedger {
  /** One record's row, or null when the sync never read it. */
  find(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    id: string,
  ): Promise<ZohoCatalogueUnseenRecord | null>;
  /** The newest Modified_Time already assessed for each id, when there is one. */
  assessedVersions(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    ids: readonly string[],
  ): Promise<Map<string, Date>>;
  /**
   * Marks records as seen now (and present in Zoho again). The assessed time only moves forward.
   */
  markSeen(
    mode: ZohoCatalogueSyncMode,
    records: readonly ZohoCatalogueSeenRecord[],
    now: Date,
  ): Promise<void>;
  /**
   * One page of a module's records last seen before a time (a full pass that started then did not
   * read them), either not yet confirmed gone or already gone. Ordered by id, after `afterId`, so a
   * caller pages over every candidate with a cursor and none starves another.
   */
  notSeenSince(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    since: Date,
    page: ZohoCatalogueUnseenPage,
  ): Promise<ZohoCatalogueUnseenRecord[]>;
  /** Records confirmed deleted in Zoho; a later sighting clears it. */
  markGone(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    ids: readonly string[],
    now: Date,
  ): Promise<void>;
}

export type ZohoCatalogueRunSummary = {
  runId: string;
  kind: ZohoCatalogueRunKind;
  mode: ZohoCatalogueSyncMode;
  status: ZohoCatalogueRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  readProducts: number;
  readPrintProducts: number;
  creditsRemaining: number | null;
  byOutcome: Record<ZohoCatalogueModule, ZohoCatalogueSummary>;
  /** Skip and hold reasons, most common first. */
  reasons: {
    module: ZohoCatalogueModule;
    outcome: "skipped" | "hold";
    reason: string;
    count: number;
  }[];
  /** The codes a create would issue, newest pass only, at most 50. */
  wouldIssue: {
    module: ZohoCatalogueModule;
    zohoRecordId: string;
    title: string | null;
    code: string;
  }[];
  /** The oldest Zoho modified time among held records in the pass, or null when none is held. */
  oldestHoldAt: Date | null;
  /** Live: records LAX Shop refused because `PRINT_CATALOGUE_MASTER` is still `lax`; absent when none. */
  flagsOutOfOrder?: number;
  /**
   * Live: the allow-list's full pass waits after full passes that failed or stopped in a row, so
   * this check ran incremental; absent otherwise.
   */
  fullPassPending?: { failures: number; retryAt: Date };
};

/** Reads the passes for LAX Admin's Last check. Nothing here changes a pass. */
export interface IZohoCatalogueSyncRunReader {
  latestRun(kind: ZohoCatalogueRunKind): Promise<ZohoCatalogueRunSummary | null>;
}
