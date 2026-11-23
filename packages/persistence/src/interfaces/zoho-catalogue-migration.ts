/**
 * The report of the Zoho catalogue cut-over (design zoho-catalogue-master 4.2 and 4.3): the
 * migrate and revert scripts record each run, and what each found and wrote, here. The revert reads
 * back the Zoho values an apply recorded before it wrote.
 */
export type ZohoCatalogueMigrationStep =
  | "migrate_dry_run"
  | "migrate_apply"
  | "revert_dry_run"
  | "revert_apply";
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
  /** The newest run of a step, or null. */
  latestRun(step: ZohoCatalogueMigrationStep): Promise<ZohoCatalogueMigrationRunRow | null>;
}
