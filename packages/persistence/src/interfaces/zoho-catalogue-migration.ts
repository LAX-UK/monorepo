/**
 * The report of the Zoho catalogue cut-over (design zoho-catalogue-master 4.2 and 4.3): the
 * migrate and revert scripts record each run, and what each found and wrote, here. The revert reads
 * back the Zoho values an apply recorded before it wrote.
 */
export type ZohoCatalogueMigrationStep =
  | "migrate_dry_run"
  | "migrate_apply"
  | "revert_dry_run"
  | "revert_apply"
  /** The revert after the flip: Zoho's print fields copied back into LAX Shop first (4.3). */
  | "copy_back_dry_run"
  | "copy_back_apply";
export type ZohoCatalogueMigrationRunStatus = "running" | "finished" | "refused" | "failed";

/** One line of a run's report: a LAX print run with its class, or another finding. */
export type ZohoCatalogueMigrationOutcomeInput = {
  /** `run:<listing id>`, `zoho:<record id>`, `ledger:<record id>`, `sku-…:<code>`; unique per run. */
  subject: string;
  class: string | null;
  finding: string | null;
  laxArtworkId: string | null;
  zohoRecordId: string | null;
  code: string | null;
  title: string | null;
  detail: Record<string, unknown>;
  error: string | null;
};

export type ZohoCatalogueMigrationOutcome = ZohoCatalogueMigrationOutcomeInput & {
  runId: string;
  step: ZohoCatalogueMigrationStep;
  recordedAt: Date;
};

export type ZohoCatalogueMigrationRunRow = {
  runId: string;
  step: ZohoCatalogueMigrationStep;
  status: ZohoCatalogueMigrationRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  summary: Record<string, unknown>;
};

/** A Zoho field value as written: a lookup by id, a multi-select as a list, blank as null. */
export type ZohoCatalogueJournalValue = string | number | boolean | null | readonly string[];
export type ZohoCatalogueJournalTargetKind = "print_run" | "ledger";
/** `planned` until Zoho answered the write: then `written`, or `failed` with its error. */
export type ZohoCatalogueJournalState = "planned" | "written" | "failed";

/** One field of one Zoho write the apply is about to send, with what Zoho held before it. */
export type ZohoCatalogueJournalEntryInput = {
  runId: string;
  laxArtworkId: string;
  targetKind: ZohoCatalogueJournalTargetKind;
  /** The `Print_Products` record id or the ledger's mirror key; null for a record being created. */
  targetRef: string | null;
  field: string;
  before: ZohoCatalogueJournalValue;
  planned: ZohoCatalogueJournalValue;
};

export type ZohoCatalogueJournalEntry = ZohoCatalogueJournalEntryInput & {
  state: ZohoCatalogueJournalState;
  error: string | null;
  plannedAt: Date;
  settledAt: Date | null;
};

export interface IZohoCatalogueMigrationReport {
  /** Starts a run (each run of a script has its own id, with the time it started). */
  startRun(input: {
    runId: string;
    step: ZohoCatalogueMigrationStep;
    startedAt: Date;
  }): Promise<void>;
  finishRun(
    runId: string,
    end: {
      status: Exclude<ZohoCatalogueMigrationRunStatus, "running">;
      finishedAt: Date;
      summary: Record<string, unknown>;
    },
  ): Promise<void>;
  /** Adds report lines; a subject already in the run is replaced. */
  record(
    runId: string,
    step: ZohoCatalogueMigrationStep,
    outcomes: readonly ZohoCatalogueMigrationOutcomeInput[],
    recordedAt: Date,
  ): Promise<void>;
  /** Every line a run recorded, by subject. */
  outcomesOf(runId: string): Promise<ZohoCatalogueMigrationOutcome[]>;
  /** Every line of every run of a step, oldest first (the revert reads all applies). */
  outcomesOfStep(step: ZohoCatalogueMigrationStep): Promise<ZohoCatalogueMigrationOutcome[]>;
  /** The newest run of a step, or null; with `ran`, the newest that was not refused. */
  latestRun(
    step: ZohoCatalogueMigrationStep,
    options?: { ran?: boolean },
  ): Promise<ZohoCatalogueMigrationRunRow | null>;
  /**
   * The write-ahead journal: records the fields of one Zoho write, with Zoho's values before it,
   * and returns once they are committed. The caller sends the write only after this resolves.
   */
  journalPlanned(
    entries: readonly ZohoCatalogueJournalEntryInput[],
    plannedAt: Date,
  ): Promise<void>;
  /** Settles a journalled write once Zoho has answered it; a created record gets its id here. */
  journalSettled(
    write: {
      runId: string;
      laxArtworkId: string;
      targetKind: ZohoCatalogueJournalTargetKind;
    },
    result: { state: "written" | "failed"; targetRef?: string | null; error?: string | null },
    settledAt: Date,
  ): Promise<void>;
  /**
   * The journal of the current cut-over cycle, oldest first: every apply that wrote since the
   * latest revert apply that put everything back (finished, or failed with `restoreErrors` 0 in
   * its summary: only a re-mirror refused) before the latest such apply. What a revert puts back. An
   * earlier cycle's values were restored by its revert; a revert run again with no apply since
   * reads the same cycle and finds it already restored.
   */
  journalOfCurrentCycle(): Promise<ZohoCatalogueJournalEntry[]>;
  /**
   * Ends, as failed, the runs of these steps still marked running: their process died (the
   * caller holds the cut-over lock, so none is running). Returns their ids.
   */
  abandonRunning(steps: readonly ZohoCatalogueMigrationStep[], finishedAt: Date): Promise<string[]>;
}

/** The print group mirror's effective mode; `shadow` is the cut-over's (design 4.3 step 3). */
export type ZohoCutoverGroupMode = "off" | "dry_run" | "shadow" | "live";

/** A running worker's Zoho print modes, as it runs them. */
export type ZohoCutoverWorkerModes = {
  instanceId: string;
  fulfilmentMode: "off" | "dry_run" | "live";
  groupMode: ZohoCutoverGroupMode;
  catalogueMode: "off" | "dry_run" | "live";
  startedAt: Date;
  seenAt: Date;
};

/**
 * Where each running worker reports the Zoho print modes it runs with, while it runs, and where
 * the cut-over scripts read them: the apply and the revert check the running system, never the
 * operator's own shell.
 */
export interface IZohoCutoverWorkerModes {
  report(modes: ZohoCutoverWorkerModes): Promise<void>;
  /** Every worker that reported at or after `since`, newest first. */
  seenSince(since: Date): Promise<ZohoCutoverWorkerModes[]>;
}

/**
 * One cut-over write at a time: an apply, or a revert apply, holds this for its whole run, and
 * another is refused while it does. Released when the run ends, or when its process dies.
 */
export interface IZohoCutoverLock {
  tryWithLock<T>(fn: () => Promise<T>): Promise<{ acquired: true; value: T } | { acquired: false }>;
}

/**
 * One Zoho record applied at a time by the live inbound sync (design 3.3, PR 3b). Tried, never
 * waited for: a record another session holds is left for the next pass.
 */
export interface IZohoCatalogueRecordLock {
  tryWithRecordLock<T>(
    module: "Products" | "Print_Products",
    zohoRecordId: string,
    fn: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }>;
}
