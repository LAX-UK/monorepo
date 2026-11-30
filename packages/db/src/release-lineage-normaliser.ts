import {
  PRODUCTION_LEDGER_CORRECTIONS,
  type RequiredObject,
  assertApprovedReleaseHead,
  requiredObjectKey,
} from "./release-lineage-mapping.js";
import {
  type AppliedCorrectionRow,
  type ArchivedReleaseRow,
  type CorrectionToApply,
  type JournalMigration,
  type LedgerRow,
  type NormalisationPlan,
  type ReleaseRowToArchive,
  planReleaseLineageNormalisation,
} from "./release-lineage-normalisation.js";

/** What normalisation reads and writes, inside one transaction. */
export interface ReleaseLineageLedger {
  readLedger(): Promise<LedgerRow[]>;
  readArchive(): Promise<ArchivedReleaseRow[]>;
  readAppliedCorrections(): Promise<AppliedCorrectionRow[]>;
  /** The subset of `objects` that exist in the database. */
  readExistingObjects(objects: readonly RequiredObject[]): Promise<RequiredObject[]>;
  /** Keep each original row in the corrections table, then update or insert the ledger row. */
  correct(corrections: readonly CorrectionToApply[], releaseHead: string): Promise<void>;
  /** Copy the rows into the archive and remove them from the ledger. */
  archive(rows: readonly ReleaseRowToArchive[], releaseHead: string): Promise<void>;
}

export type NormalisationMode = "dry-run" | "apply";

/**
 * Runs `work` in one transaction. A dry run must not write: the adapter opens it read-only and
 * always rolls back. An apply locks the ledger first and commits only if `work` succeeds.
 */
export interface ReleaseLineageUnitOfWork {
  run<T>(mode: NormalisationMode, work: (ledger: ReleaseLineageLedger) => Promise<T>): Promise<T>;
}

export type NormalisationReport = {
  mode: NormalisationMode;
  releaseHead: string;
  plan: NormalisationPlan;
  /** True only when this run corrected and archived ledger rows. */
  wrote: boolean;
};

export async function normaliseReleaseLineage(options: {
  unitOfWork: ReleaseLineageUnitOfWork;
  journal: readonly JournalMigration[];
  releaseHead: string;
  mode: NormalisationMode;
}): Promise<NormalisationReport> {
  assertApprovedReleaseHead(options.releaseHead);
  return options.unitOfWork.run(options.mode, async (ledger) => {
    const existing = await ledger.readExistingObjects(
      PRODUCTION_LEDGER_CORRECTIONS.flatMap((c) => (c.kind === "record" ? c.requiredObjects : [])),
    );
    const plan = planReleaseLineageNormalisation({
      ledger: await ledger.readLedger(),
      archive: await ledger.readArchive(),
      appliedCorrections: await ledger.readAppliedCorrections(),
      existingObjects: new Set(existing.map(requiredObjectKey)),
      journal: options.journal,
    });
    const report = { mode: options.mode, releaseHead: options.releaseHead, plan };
    if (options.mode === "apply" && plan.status === "normalise") {
      await ledger.correct(plan.corrections, options.releaseHead);
      await ledger.archive(plan.rows, options.releaseHead);
      return { ...report, wrote: true };
    }
    return { ...report, wrote: false };
  });
}
