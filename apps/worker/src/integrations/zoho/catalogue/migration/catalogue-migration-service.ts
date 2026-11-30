import {
  MIGRATION_APPLIED_CLASSES,
  MIGRATION_BLOCKS,
  MIGRATION_BLOCK_ACTIONS,
  type MigrationBlock,
  type MigrationClass,
  type MigrationFinding,
  type MigrationRunPlan,
  type MigrationZohoLedger,
  type MigrationZohoRun,
  type ZohoWrite,
  claimsCompanionRun,
  claimsMainRun,
  classifyMigrationRun,
  migrationClassCounts,
  migrationIsSettled,
  migrationIsVerified,
  migrationLedgerPlan,
  migrationRunKeys,
  parsePrintSku,
  skuOfferRefusal,
} from "@auction/artwork-register-contracts";
import type {
  IArtworkRegisterRepository,
  IDomainEventDeliveryRepository,
  IZohoCatalogueMigrationReport,
  IZohoCutoverLock,
  ZohoCatalogueJournalTargetKind,
  ZohoCatalogueMigrationOutcomeInput,
  ZohoCatalogueMigrationStep,
} from "@auction/persistence/interfaces";
import { GROUP_MIRROR_EVENT_TYPES, GROUP_MIRROR_SKIP, ZOHO_MIRROR_CONSUMER } from "@auction/types";
import type { Logger } from "pino";
import { revertRestoreCompleted } from "./catalogue-revert-service.js";
import type { CutoverGuardStep } from "./cutover-guard.js";
import type {
  CatalogueMigrationLaxReader,
  CatalogueMigrationZoho,
  MigrationLaxRunFacts,
  MigrationZohoSku,
} from "./migration-ports.js";

/** Group deliveries closed per statement as superseded. */
export const SUPERSEDED_PAGE_SIZE = 500;

export type CatalogueMigrationDeps = {
  lax: Pick<CatalogueMigrationLaxReader, "runs" | "soldSkus">;
  zoho: CatalogueMigrationZoho;
  register: Pick<IArtworkRegisterRepository, "issuePrintGroup">;
  report: IZohoCatalogueMigrationReport;
  deliveries: Pick<
    IDomainEventDeliveryRepository,
    "closeOpenForEventTypes" | "countOpenForEventTypes"
  >;
  /** One cut-over write at a time: held for the whole apply. */
  lock: IZohoCutoverLock;
  /**
   * Why the running system does not allow the apply now (the running worker's print group
   * mirror is not in the shadow), or null. Checked before the apply and again before each run's
   * writes, so a worker restarted out of the shadow mid-apply stops it.
   */
  guard: (step: CutoverGuardStep) => Promise<string | null>;
  log: Pick<Logger, "info" | "warn">;
  now?: () => Date;
};

/** One LAX run and what the migration makes of it, with the ledger Zoho holds for it now. */
export type MigrationLine = {
  lax: MigrationLaxRunFacts;
  plan: MigrationRunPlan;
  ledger: MigrationZohoLedger | null;
};

/** A report line that is not a LAX run: a Zoho record no run claims, a ledger, a SKU. */
export type MigrationFindingLine = {
  subject: string;
  finding: MigrationFinding | null;
  /** `zoho_only` for a record no LAX run claims. */
  class: Extract<MigrationClass, "zoho_only"> | null;
  zohoRecordId: string | null;
  laxArtworkId: string | null;
  code: string | null;
  title: string | null;
  detail: Record<string, unknown>;
};

export type MigrationPlan = {
  lines: MigrationLine[];
  findings: MigrationFindingLine[];
  classes: MigrationClass[];
};

export type MigrationSummary = {
  runId: string;
  step: Extract<ZohoCatalogueMigrationStep, "migrate_dry_run" | "migrate_apply">;
  status: "finished" | "refused" | "failed";
  classes: Record<MigrationClass, number>;
  findings: Partial<Record<MigrationFinding, number>>;
  /** Only `matched`, `matched_fill`, `matched_open_convert`, `lax_only`, `zoho_only` (4.3 step 2). */
  settled: boolean;
  /**
   * Only `matched` (and `zoho_only`, which is a record, not a run), with no write pending: the
   * verify of 4.3 step 6. A `matched` run can still carry a refresh of the LAX-owned fields (a sale
   * during the freeze moves the `LAX_*` limits); it is counted in `matchedWithLaxRefresh` and
   * keeps `verified` false until an apply has written it.
   */
  verified: boolean;
  /** `matched` runs that still carry a write of LAX-owned fields (`LAX_*` limits, the ledger). */
  matchedWithLaxRefresh: number;
  /** Group deliveries still pending, retrying or dead-lettered (closed by an apply). */
  openGroupDeliveries: number;
  /** Apply only: what it wrote. */
  applied?: {
    printRunsWritten: number;
    printRunsCreated: number;
    ledgersWritten: number;
    registerRowsLinked: number;
    supersededDeliveriesClosed: number;
    errors: number;
  };
  refusal?: string;
};

/** A `matched` run whose plan still writes LAX-owned fields. */
const carriesLaxRefresh = (line: MigrationLine) =>
  line.plan.class === "matched" &&
  (line.plan.printProductWrite !== null || line.plan.ledgerWrite !== null);

const runSubject = (artworkId: string) => `run:${artworkId}`;

function counts<T extends string>(values: readonly (T | null)[]): Partial<Record<T, number>> {
  const result: Partial<Record<T, number>> = {};
  for (const value of values) if (value) result[value] = (result[value] ?? 0) + 1;
  return result;
}

/**
 * The one-off migration that makes Zoho the print catalogue master (design zoho-catalogue-master,
 * 4.2 to 4.4): `dryRun` reads LAX and Zoho, classifies every LAX print run and records the report
 * (run id `migrate:dry_run:<time>`), writing nothing to Zoho or the register. `apply` classifies
 * afresh and, only when the report is settled, writes: fills blanks, converts open runs, creates
 * `lax_only` records and their ledgers, links register rows, and closes the group mirror's
 * pending or failed deliveries as superseded. Each write is journalled first, with the values Zoho
 * held before it, which the revert reads. Run again, it finds nothing left to write.
 */
export class CatalogueMigrationService {
  private readonly now: () => Date;

  constructor(private readonly deps: CatalogueMigrationDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** Reads LAX and Zoho and classifies every run (4.1, 4.2). Writes nothing anywhere. */
  async plan(): Promise<MigrationPlan> {
    const { lax, zoho } = this.deps;
    const runs = await lax.runs();
    const records = await zoho.printRuns();
    const ledgers = await zoho.ledgers();
    const skus = await zoho.skus();
    const recordIds = new Set(records.map((r) => r.id));
    const ledgerByKey = new Map<string, MigrationZohoLedger>();
    for (const ledger of ledgers) if (ledger.mirrorKey) ledgerByKey.set(ledger.mirrorKey, ledger);

    // Two runs of one original with one size and paper cannot both be named (3.1).
    const specCount = new Map<string, number>();
    const specKey = (run: MigrationLaxRunFacts) =>
      run.size && run.paper && run.original.zohoProductId
        ? `${run.original.zohoProductId}|${run.size}|${run.paper}`
        : null;
    for (const run of runs) {
      const key = specKey(run);
      if (key) specCount.set(key, (specCount.get(key) ?? 0) + 1);
    }

    const lines: MigrationLine[] = [];
    const byArtwork = new Map<string, MigrationLine>();
    // Every record some LAX run claims, blocked runs included, so none of them reads `zoho_only`.
    const claimed = new Set<string>();
    const classify = (run: MigrationLaxRunFacts) => {
      const keys = migrationRunKeys(run);
      const ledger = keys.ledgerKey ? (ledgerByKey.get(keys.ledgerKey) ?? null) : null;
      const candidates = records.filter((record) =>
        run.role === "main"
          ? claimsMainRun(record, {
              registerZohoId: run.registerZohoId,
              printGroupId: keys.printGroupId,
              originalZohoId: run.original.zohoProductId,
            })
          : claimsCompanionRun(record, {
              runRef: keys.runRef,
              originalZohoId: run.original.zohoProductId,
              size: run.size,
              paper: run.paper,
            }),
      );
      for (const record of candidates) claimed.add(record.id);
      const mainLine = run.mainArtworkId ? byArtwork.get(run.mainArtworkId) : undefined;
      const spec = specKey(run);
      const plan = classifyMigrationRun(run, {
        candidates,
        registerRecordMissing: run.registerZohoId !== null && !recordIds.has(run.registerZohoId),
        ledger,
        main:
          run.role === "companion"
            ? mainLine
              ? { class: mainLine.plan.class, zohoRecordId: mainLine.plan.zohoRecordId }
              : { class: "blocked", zohoRecordId: null }
            : null,
        sameSpecAsAnotherRun: spec !== null && (specCount.get(spec) ?? 0) > 1,
      });
      const line = { lax: run, plan, ledger };
      lines.push(line);
      byArtwork.set(run.artworkId, line);
    };
    // Main runs first: a companion's class and its main run link depend on its main run's.
    for (const run of runs.filter((r) => r.role === "main")) classify(run);
    for (const run of runs.filter((r) => r.role === "companion")) classify(run);

    const findings = [
      ...this.zohoOnly(records, claimed),
      ...this.orphanedLedgers(ledgers, lines),
      ...this.skuFindings(skus, lines),
      ...(await this.missingSkus(skus, lines)),
    ];
    return {
      lines,
      findings,
      classes: [
        ...lines.map((l) => l.plan.class),
        ...findings.flatMap((f) => (f.class ? [f.class] : [])),
      ],
    };
  }

  /** The dry run (4.2): the report, and nothing written to Zoho or LAX's catalogue. */
  async dryRun(): Promise<MigrationSummary> {
    const startedAt = this.now();
    const runId = `migrate:dry_run:${startedAt.toISOString()}`;
    const step = "migrate_dry_run" as const;
    await this.deps.report.startRun({ runId, step, startedAt });
    try {
      const plan = await this.plan();
      await this.deps.report.record(runId, step, this.outcomes(plan), this.now());
      const summary = await this.summarise(runId, step, "finished", plan);
      await this.finish(summary);
      return summary;
    } catch (error) {
      await this.fail(runId, error);
      throw error;
    }
  }

  /**
   * The apply (4.3 step 5), one at a time: refused while another apply or a revert apply holds
   * the cut-over lock. Refused, writing nothing, when the running worker's print group mirror is
   * not in the shadow (it would put back what the open conversion blanks) or when the report is
   * not settled. Every Zoho write is journalled, with Zoho's values before it, and the journal row
   * committed before the write is sent (write ahead), so a crash at any point can be reverted.
   */
  async apply(): Promise<MigrationSummary> {
    const step = "migrate_apply" as const;
    const locked = await this.deps.lock.tryWithLock(() => this.applyLocked());
    if (locked.acquired) return locked.value;
    const startedAt = this.now();
    const runId = `migrate:apply:${startedAt.toISOString()}`;
    const refusal =
      "Another apply or revert apply of the catalogue cut-over is running: wait for it to finish, then run this again";
    await this.deps.report.startRun({ runId, step, startedAt });
    const summary: MigrationSummary = {
      runId,
      step,
      status: "refused",
      classes: migrationClassCounts([]),
      findings: {},
      settled: false,
      verified: false,
      matchedWithLaxRefresh: 0,
      openGroupDeliveries: await this.openGroupDeliveries(),
      refusal,
    };
    await this.finish(summary);
    this.deps.log.warn({ runId, refusal }, "catalogue migration apply refused; nothing written");
    return summary;
  }

  /**
   * Why a new apply must wait for the last revert: the latest revert apply that ran did not put
   * everything back (a restore write failed, or it died). A new cycle on top of it would mix the
   * two cycles' before values; the operator runs the revert again until it finishes.
   */
  private async unfinishedRevert(): Promise<string | null> {
    const revert = await this.deps.report.latestRun("revert_apply", { ran: true });
    if (!revert || revertRestoreCompleted(revert)) return null;
    const errors = revert.summary.restoreErrors;
    return `The last revert apply (${revert.runId}) did not put everything back (${
      typeof errors === "number" ? `${errors} restore error(s)` : `status ${revert.status}`
    }): run zoho:catalogue-master-revert --apply again until it finishes, then apply`;
  }

  private async applyLocked(): Promise<MigrationSummary> {
    const startedAt = this.now();
    const runId = `migrate:apply:${startedAt.toISOString()}`;
    const step = "migrate_apply" as const;
    // Holding the lock, no other cut-over write runs: a run still marked running died.
    const abandoned = await this.deps.report.abandonRunning(
      ["migrate_apply", "revert_apply"],
      startedAt,
    );
    if (abandoned.length > 0) {
      this.deps.log.warn(
        { abandoned },
        "catalogue cut-over runs left running by a process that ended were marked failed; their journal is kept",
      );
    }
    await this.deps.report.startRun({ runId, step, startedAt });
    try {
      const plan = await this.plan();
      let refusal = await this.deps.guard(step);
      if (!refusal) refusal = await this.unfinishedRevert();
      if (!refusal && !migrationIsSettled(plan.classes)) {
        refusal =
          "The report is not settled: settle matched_differs, ambiguous and blocked runs until the dry run shows none";
      }
      if (refusal) {
        await this.deps.report.record(runId, step, this.outcomes(plan), this.now());
        const summary = { ...(await this.summarise(runId, step, "refused", plan)), refusal };
        await this.finish(summary);
        this.deps.log.warn(
          { runId, refusal },
          "catalogue migration apply refused; nothing written",
        );
        return summary;
      }

      const applied = {
        printRunsWritten: 0,
        printRunsCreated: 0,
        ledgersWritten: 0,
        registerRowsLinked: 0,
        supersededDeliveriesClosed: 0,
        errors: 0,
      };
      const createdIds = new Map<string, string>();
      let stoppedBy: string | null = null;
      for (const line of plan.lines) {
        if (stoppedBy === null && MIGRATION_APPLIED_CLASSES.includes(line.plan.class)) {
          // The running system again, before this run's writes: a worker restarted out of the
          // shadow during the apply would write the plan back, so the apply stops here.
          stoppedBy = await this.deps.guard(step);
        }
        if (stoppedBy !== null || !MIGRATION_APPLIED_CLASSES.includes(line.plan.class)) {
          await this.deps.report.record(runId, step, [this.outcome(line)], this.now());
          continue;
        }
        const result = await this.applyLine(runId, line, createdIds);
        applied.printRunsWritten += result.printRunWritten ? 1 : 0;
        applied.printRunsCreated += result.created ? 1 : 0;
        applied.ledgersWritten += result.ledgerWritten ? 1 : 0;
        applied.registerRowsLinked += result.registerLinked ? 1 : 0;
        applied.errors += result.error ? 1 : 0;
        // Each run's line is recorded as soon as it is written, not at the end.
        await this.deps.report.record(runId, step, [result.outcome], this.now());
      }
      await this.deps.report.record(
        runId,
        step,
        plan.findings.map((f) => this.findingOutcome(f)),
        this.now(),
      );

      if (applied.errors === 0 && stoppedBy === null) {
        applied.supersededDeliveriesClosed = await this.closeSupersededDeliveries();
      }
      const failed = applied.errors > 0 || stoppedBy !== null;
      const summary: MigrationSummary = {
        ...(await this.summarise(runId, step, failed ? "failed" : "finished", plan)),
        applied,
        ...(stoppedBy !== null ? { refusal: `Stopped part-way: ${stoppedBy}` } : {}),
      };
      await this.finish(summary);
      this.deps.log.info({ runId, applied, stoppedBy }, "catalogue migration applied");
      return summary;
    } catch (error) {
      await this.fail(runId, error);
      throw error;
    }
  }

  /**
   * Journals one Zoho write (each field, with Zoho's value before it) and returns once the
   * journal is committed: the write is sent only after. A record being created has no id yet.
   */
  private async journal(
    runId: string,
    laxArtworkId: string,
    targetKind: ZohoCatalogueJournalTargetKind,
    targetRef: string | null,
    write: ZohoWrite,
    before: ZohoWrite | null,
  ): Promise<void> {
    await this.deps.report.journalPlanned(
      Object.entries(write).map(([field, planned]) => ({
        runId,
        laxArtworkId,
        targetKind,
        targetRef,
        field,
        before: before?.[field] ?? null,
        planned,
      })),
      this.now(),
    );
  }

  /**
   * Marks a journalled write answered. If this cannot be recorded the row stays `planned`, which
   * the revert reads against Zoho, so it is logged and the apply goes on.
   */
  private async settle(
    runId: string,
    laxArtworkId: string,
    targetKind: ZohoCatalogueJournalTargetKind,
    result: { state: "written" | "failed"; targetRef?: string | null; error?: string | null },
  ): Promise<void> {
    try {
      await this.deps.report.journalSettled(
        { runId, laxArtworkId, targetKind },
        result,
        this.now(),
      );
    } catch (error) {
      this.deps.log.warn(
        { runId, laxArtworkId, targetKind, err: error },
        "catalogue migration could not settle a journalled write; it stays planned and the revert reads Zoho for it",
      );
    }
  }

  /** Sends a journalled write and settles its journal rows with the answer. */
  private async journalledWrite<T>(
    runId: string,
    laxArtworkId: string,
    targetKind: ZohoCatalogueJournalTargetKind,
    send: () => Promise<T>,
    targetRefOf: (value: T) => string | null,
  ): Promise<T> {
    let value: T;
    try {
      value = await send();
    } catch (error) {
      await this.settle(runId, laxArtworkId, targetKind, {
        state: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    await this.settle(runId, laxArtworkId, targetKind, {
      state: "written",
      targetRef: targetRefOf(value),
    });
    return value;
  }

  /**
   * Writes one run. A write that fails is recorded with its error and the apply goes on with the
   * other runs; the next apply retries it (every write is keyed or by id, so nothing duplicates).
   * Whatever was written before the failure is in the journal, so the revert still restores it.
   */
  private async applyLine(
    runId: string,
    line: MigrationLine,
    createdIds: Map<string, string>,
  ): Promise<{
    outcome: ZohoCatalogueMigrationOutcomeInput;
    printRunWritten: boolean;
    created: boolean;
    ledgerWritten: boolean;
    registerLinked: boolean;
    error: string | null;
  }> {
    const { zoho, register } = this.deps;
    const { lax, plan } = line;
    const wrote: { printRun: ZohoWrite | null; ledger: ZohoWrite | null } = {
      printRun: null,
      ledger: null,
    };
    let ledgerBefore: ZohoWrite | null = null;
    let recordId = plan.zohoRecordId;
    let created = false;
    let ledgerWritten = false;
    let registerLinked = false;
    let error: string | null = null;
    try {
      let write = plan.printProductWrite;
      if (lax.role === "companion" && write && !write.Main_Print_Run) {
        // The main run was created in this apply, so its record id is known only now. A companion
        // is never created without its main run: if that failed, this one waits for the next apply.
        const mainId = lax.mainArtworkId ? createdIds.get(lax.mainArtworkId) : undefined;
        if (!mainId)
          throw new Error("its main run has no Zoho record yet; the next apply makes both");
        write = { ...write, Main_Print_Run: mainId };
      }
      if (plan.class === "lax_only" && write) {
        const key = lax.role === "main" ? "Print_Group_ID" : "LAX_Run_Ref";
        const creating = write;
        await this.journal(runId, lax.artworkId, "print_run", null, creating, null);
        recordId = await this.journalledWrite(
          runId,
          lax.artworkId,
          "print_run",
          () => zoho.upsertPrintRun(creating, key),
          (id) => id,
        );
        createdIds.set(lax.artworkId, recordId);
        created = true;
        wrote.printRun = write;
      } else if (recordId && write) {
        const id = recordId;
        const updating = write;
        await this.journal(
          runId,
          lax.artworkId,
          "print_run",
          id,
          updating,
          plan.printProductBefore,
        );
        await this.journalledWrite(
          runId,
          lax.artworkId,
          "print_run",
          () => zoho.updatePrintRun(id, updating),
          () => id,
        );
        wrote.printRun = write;
      }
      if (!recordId) throw new Error("print run has no Zoho record after the write");

      if (plan.registerLink && lax.originalRegisterId) {
        const issued = await register.issuePrintGroup(
          lax.originalRegisterId,
          {
            zohoProductId: recordId,
            title: lax.title,
            medium: lax.medium,
            dimensions: lax.dimensions,
            year: lax.year,
            imageRefs: [],
            catalogueStatus: null,
          },
          "system",
          this.now(),
        );
        if (!issued.ok && issued.reason !== "print_group_exists") {
          throw new Error(`register: ${issued.reason}: ${issued.message}`);
        }
        registerLinked = issued.ok;
      }

      // A record created now gets its ledger linked to it; the plan could not know its id. The
      // ledger Zoho already holds (one left behind by a deleted record) is planned against, so
      // its stale numbered size is blanked in this apply, not the next.
      const ledgerPlan =
        created && plan.ledgerKey
          ? migrationLedgerPlan(lax, plan.ledgerKey, recordId, line.ledger)
          : { write: plan.ledgerWrite, before: plan.ledgerBefore };
      const ledgerKey = plan.ledgerKey;
      const ledgerWrite = ledgerPlan.write;
      if (ledgerWrite && ledgerKey) {
        await this.journal(
          runId,
          lax.artworkId,
          "ledger",
          ledgerKey,
          ledgerWrite,
          ledgerPlan.before,
        );
        await this.journalledWrite(
          runId,
          lax.artworkId,
          "ledger",
          () => zoho.upsertLedger({ ...ledgerWrite, LAX_Mirror_Key: ledgerKey }),
          () => ledgerKey,
        );
        wrote.ledger = ledgerWrite;
        ledgerBefore = ledgerPlan.before;
        ledgerWritten = true;
      }
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
      this.deps.log.warn(
        { artworkId: lax.artworkId, recordId, error },
        "catalogue migration could not write a run; the next apply retries it",
      );
    }
    const outcome = this.outcome(line, {
      zohoRecordId: recordId,
      error,
      applied: {
        printRun: wrote.printRun,
        printRunBefore: wrote.printRun ? plan.printProductBefore : null,
        ledger: wrote.ledger,
        ledgerBefore: wrote.ledger ? ledgerBefore : null,
        created,
        registerLinked,
      },
    });
    return {
      outcome,
      printRunWritten: wrote.printRun !== null,
      created,
      ledgerWritten,
      registerLinked,
      error,
    };
  }

  /** Closes the group mirror's pending, retrying and dead-lettered deliveries (4.4). */
  private async closeSupersededDeliveries(): Promise<number> {
    let closed = 0;
    for (;;) {
      const n = await this.deps.deliveries.closeOpenForEventTypes({
        consumer: ZOHO_MIRROR_CONSUMER.order,
        eventTypes: GROUP_MIRROR_EVENT_TYPES,
        reason: GROUP_MIRROR_SKIP.supersededByZohoMaster,
        limit: SUPERSEDED_PAGE_SIZE,
        now: this.now(),
      });
      closed += n;
      if (n < SUPERSEDED_PAGE_SIZE) return closed;
    }
  }

  private zohoOnly(
    records: readonly MigrationZohoRun[],
    claimed: ReadonlySet<string>,
  ): MigrationFindingLine[] {
    return records
      .filter((record) => !claimed.has(record.id))
      .map((record) => ({
        subject: `zoho:${record.id}`,
        finding: null,
        class: "zoho_only" as const,
        zohoRecordId: record.id,
        laxArtworkId: null,
        code: record.runRef ?? record.printGroupId,
        title: record.name,
        detail: {
          runRole: record.runRole,
          linkedOriginalArtwork: record.linkedOriginalArtwork,
          printSize: record.printSize,
          printPaper: record.printPaper,
        },
      }));
  }

  private orphanedLedgers(
    ledgers: readonly MigrationZohoLedger[],
    lines: readonly MigrationLine[],
  ): MigrationFindingLine[] {
    const keys = new Set(lines.flatMap((l) => (l.plan.ledgerKey ? [l.plan.ledgerKey] : [])));
    return ledgers
      .filter((ledger) => !ledger.mirrorKey || !keys.has(ledger.mirrorKey))
      .map((ledger) => ({
        subject: `ledger:${ledger.id}`,
        finding: "ledger_orphaned" as const,
        class: null,
        zohoRecordId: ledger.id,
        laxArtworkId: null,
        code: ledger.mirrorKey,
        title: null,
        detail: { linkedPrintProductGroup: ledger.linkedPrintProductGroup },
      }));
  }

  /** Duplicate SKU records, and SKUs with parts outside their run's (to-be-seeded) offer. */
  private skuFindings(
    skus: readonly MigrationZohoSku[],
    lines: readonly MigrationLine[],
  ): MigrationFindingLine[] {
    const findings: MigrationFindingLine[] = [];
    const seen = new Map<string, string[]>();
    for (const record of skus) {
      if (record.sku) seen.set(record.sku, [...(seen.get(record.sku) ?? []), record.id]);
    }
    for (const [sku, ids] of seen) {
      if (ids.length > 1) {
        findings.push({
          subject: `sku-duplicate:${sku}`,
          finding: "sku_duplicate",
          class: null,
          zohoRecordId: ids[0] ?? null,
          laxArtworkId: null,
          code: sku,
          title: null,
          detail: { recordIds: ids },
        });
      }
    }
    const runsByRef = new Map(
      lines.flatMap((l) => (l.plan.runRef ? [[l.plan.runRef, l] as const] : [])),
    );
    for (const record of skus) {
      if (!record.sku) continue;
      const parts = parsePrintSku(record.sku);
      const line = parts
        ? runsByRef.get(`${parts.groupCode}-${parts.size}-${parts.paper}`)
        : undefined;
      const refusal =
        line?.plan.printGroupId && line.lax.size && line.lax.paper
          ? skuOfferRefusal(record.sku, {
              printGroupId: line.plan.printGroupId,
              size: line.lax.size,
              paper: line.lax.paper,
              frames: line.lax.frames,
            })
          : parts
            ? "no_run_with_this_size_and_paper"
            : "not_a_sku";
      if (refusal) {
        findings.push({
          subject: `sku-outside:${record.id}`,
          finding: "sku_outside_offer",
          class: null,
          zohoRecordId: record.id,
          laxArtworkId: line?.lax.artworkId ?? null,
          code: record.sku,
          title: null,
          detail: { refusal },
        });
      }
    }
    return findings;
  }

  /** SKUs sold in LAX with no `Print_SKUs` record, and prints sold whose SKU has no code. */
  private async missingSkus(
    skus: readonly MigrationZohoSku[],
    lines: readonly MigrationLine[],
  ): Promise<MigrationFindingLine[]> {
    const inZoho = new Set(skus.flatMap((s) => (s.sku ? [s.sku] : [])));
    const findings: MigrationFindingLine[] = [];
    for (const { lax, plan } of lines) {
      if (!plan.printGroupId) continue;
      const sold = await this.deps.lax.soldSkus(lax.artworkId, plan.printGroupId);
      const missing = new Set<string>();
      const uncoded: string[] = [];
      for (const print of sold) {
        if (print.sku === null) uncoded.push(print.reason);
        else if (!inZoho.has(print.sku)) missing.add(print.sku);
      }
      for (const sku of missing) {
        findings.push({
          subject: `sku-missing:${sku}`,
          finding: "sku_missing_in_zoho",
          class: null,
          zohoRecordId: null,
          laxArtworkId: lax.artworkId,
          code: sku,
          title: lax.title,
          detail: {},
        });
      }
      if (uncoded.length > 0) {
        findings.push({
          subject: `sku-missing:${lax.artworkId}:uncoded`,
          finding: "sku_missing_in_zoho",
          class: null,
          zohoRecordId: null,
          laxArtworkId: lax.artworkId,
          code: null,
          title: lax.title,
          detail: { prints: uncoded.length, reasons: [...new Set(uncoded)] },
        });
      }
    }
    return findings;
  }

  private outcomes(plan: MigrationPlan): ZohoCatalogueMigrationOutcomeInput[] {
    return [
      ...plan.lines.map((line) => this.outcome(line)),
      ...plan.findings.map((f) => this.findingOutcome(f)),
    ];
  }

  private outcome(
    line: MigrationLine,
    extra: {
      zohoRecordId?: string | null;
      error?: string | null;
      applied?: Record<string, unknown>;
    } = {},
  ): ZohoCatalogueMigrationOutcomeInput {
    const { lax, plan } = line;
    return {
      subject: runSubject(lax.artworkId),
      class: plan.class,
      finding: null,
      laxArtworkId: lax.artworkId,
      zohoRecordId: extra.zohoRecordId ?? plan.zohoRecordId,
      code: plan.runRef,
      title: lax.title,
      detail: {
        role: lax.role,
        mainArtworkId: lax.mainArtworkId,
        originalZohoId: lax.original.zohoProductId,
        printGroupId: plan.printGroupId,
        ledgerKey: plan.ledgerKey,
        reasons: plan.reasons,
        // What staff do to clear each block (one blocked run refuses the whole apply).
        actions: plan.reasons
          .filter((r): r is MigrationBlock => (MIGRATION_BLOCKS as readonly string[]).includes(r))
          .map((r) => MIGRATION_BLOCK_ACTIONS[r]),
        laxRefresh: carriesLaxRefresh(line),
        candidateIds: plan.candidateIds,
        differs: plan.differs,
        findings: plan.findings,
        printRunWrite: plan.printProductWrite,
        printRunBefore: plan.printProductBefore,
        ledgerWrite: plan.ledgerWrite,
        ledgerBefore: plan.ledgerBefore,
        registerLink: plan.registerLink,
        ...(extra.applied ? { applied: extra.applied } : {}),
      },
      error: extra.error ?? null,
    };
  }

  private findingOutcome(f: MigrationFindingLine): ZohoCatalogueMigrationOutcomeInput {
    return {
      subject: f.subject,
      class: f.class,
      finding: f.finding,
      laxArtworkId: f.laxArtworkId,
      zohoRecordId: f.zohoRecordId,
      code: f.code,
      title: f.title,
      detail: f.detail,
      error: null,
    };
  }

  private async summarise(
    runId: string,
    step: MigrationSummary["step"],
    status: MigrationSummary["status"],
    plan: MigrationPlan,
  ): Promise<MigrationSummary> {
    const refreshing = plan.lines.filter(carriesLaxRefresh).length;
    return {
      runId,
      step,
      status,
      classes: migrationClassCounts(plan.classes),
      findings: counts([
        ...plan.findings.map((f) => f.finding),
        ...plan.lines.flatMap((l) => l.plan.findings),
      ]),
      settled: migrationIsSettled(plan.classes),
      verified: migrationIsVerified(plan.classes) && refreshing === 0,
      matchedWithLaxRefresh: refreshing,
      openGroupDeliveries: await this.openGroupDeliveries(),
    };
  }

  private openGroupDeliveries(): Promise<number> {
    return this.deps.deliveries.countOpenForEventTypes({
      consumer: ZOHO_MIRROR_CONSUMER.order,
      eventTypes: GROUP_MIRROR_EVENT_TYPES,
    });
  }

  private async finish(summary: MigrationSummary): Promise<void> {
    const { runId, step: _step, status, ...rest } = summary;
    await this.deps.report.finishRun(runId, {
      status,
      finishedAt: this.now(),
      summary: rest as Record<string, unknown>,
    });
  }

  private async fail(runId: string, error: unknown): Promise<void> {
    await this.deps.report.finishRun(runId, {
      status: "failed",
      finishedAt: this.now(),
      summary: { error: error instanceof Error ? error.message : String(error) },
    });
  }
}
