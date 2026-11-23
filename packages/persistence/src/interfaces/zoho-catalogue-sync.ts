/**
 * The inbound catalogue sync of the Zoho catalogue-master design: originals on Zoho `Products`
 * and print runs on `Print_Products`. Until the flip it only runs as a dry run, so these are its
 * report and its bookkeeping, never the catalogue itself.
 */
export type ZohoCatalogueSyncMode = "dry_run";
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
};

/** Reads the passes for LAX Admin's Last check. Nothing here changes a pass. */
export interface IZohoCatalogueSyncRunReader {
  latestRun(kind: ZohoCatalogueRunKind): Promise<ZohoCatalogueRunSummary | null>;
}
