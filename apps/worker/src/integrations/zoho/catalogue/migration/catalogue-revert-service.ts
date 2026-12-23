import type { ZohoWrite, ZohoWriteValue } from "@auction/artwork-register-contracts";
import type {
  IZohoCatalogueMigrationReport,
  IZohoCutoverLock,
  ZohoCatalogueJournalEntry,
  ZohoCatalogueMigrationOutcomeInput,
  ZohoCatalogueMigrationStep,
} from "@auction/persistence/interfaces";
import { GROUP_MIRROR_SKIP } from "@auction/types";
import type { Logger } from "pino";
import type { CrmSyncResult } from "../../../crm/crm-sync-result.js";
import type { PrintGroupMirror } from "../../fulfilment/print-group-mirror.js";
import type { CutoverGuardStep } from "./cutover-guard.js";
import { toMigrationZohoLedgerFields, toMigrationZohoRunFields } from "./migration-fields.js";
import type { CatalogueMigrationLaxReader, CatalogueMigrationZoho } from "./migration-ports.js";

/**
 * The fields the open conversion changed from a value to blank (4.2): the numbered plan on the
 * run and the numbered size on its ledger. Only these are put back; what the apply filled from
 * blank is LAX's own value and stays (design 4.3, rollback: "LAX's values are still LAX's").
 */
export const OPEN_CONVERSION_FIELDS = {
  printRun: [
    "Total_Edition_Quantity",
    "Collector_Allocation",
    "Artist_Allocation",
    "LAX_Allocation",
  ],
  ledger: ["Total_Edition"],
} as const;

/** The revert's report lines (the `finding` column), besides the migration's own. */
export const REVERT_LINES = {
  restore: "open_conversion_restore",
  remirror: "group_remirror",
} as const;

type Target = { kind: "print_run"; recordId: string } | { kind: "ledger"; key: string };

/**
 * Whether the apply's write of a field reached Zoho: `written` (Zoho answered it), `unknown` (the
 * journal row was committed but the process died before Zoho's answer was recorded) or `failed`.
 */
export type RestorationWriteState = "written" | "unknown" | "failed";

/** One field the apply's open conversion blanked, with what Zoho held before and what it wrote. */
export type Restoration = {
  target: Target;
  artworkId: string | null;
  field: string;
  before: ZohoWriteValue;
  wrote: ZohoWriteValue;
  write: RestorationWriteState;
};

export type RestorationState =
  /** Zoho still holds what the apply wrote: put back. */
  | "to_restore"
  /** Zoho was edited since the apply (after the unfreeze): listed, then overwritten. */
  | "zoho_edited_since_apply"
  /** Zoho already holds the value from before the apply (a revert ran). */
  | "already_restored"
  /** The record is no longer in Zoho. */
  | "record_gone"
  /**
   * The apply's write of the field failed and Zoho holds neither value: Zoho's own edit, which
   * the apply never touched, so it is left as it is.
   */
  | "never_written";

export type RevertSummary = {
  runId: string;
  step: Extract<ZohoCatalogueMigrationStep, "revert_dry_run" | "revert_apply">;
  status: "finished" | "refused" | "failed";
  restorations: Record<RestorationState, number>;
  /** Main runs the re-mirror wrote (apply) or would write (dry run), and those already in sync. */
  remirror: { wouldWrite: number; wrote: number; inSync: number; skipped: number; failed: number };
  /** Apply only: restored fields that do not hold the pre-apply value after the re-mirror. */
  checkMismatches?: number;
  /**
   * Apply only: the put-back writes (step 1) Zoho refused or that threw. 0 means every value was
   * put back, whatever the re-mirror did: the cycle is closed even if the run ended `failed`.
   */
  restoreErrors?: number;
  refusal?: string;
};

export type CatalogueRevertDeps = {
  report: IZohoCatalogueMigrationReport;
  /** One cut-over write at a time: held for the whole revert apply. */
  lock: IZohoCutoverLock;
  /**
   * Why the running system does not allow the revert now (the running worker's print group
   * mirror is not live, or its inbound print sync is), or null.
   */
  guard: (step: CutoverGuardStep) => Promise<string | null>;
  zoho: Pick<
    CatalogueMigrationZoho,
    "printRun" | "ledgerByKey" | "updatePrintRun" | "upsertLedger"
  >;
  lax: Pick<CatalogueMigrationLaxReader, "runs">;
  /** The print group mirror, live: the replay of the `group` trigger for each main run. */
  groups: Pick<PrintGroupMirror, "deliver" | "preview">;
  log: Pick<Logger, "info" | "warn">;
  now?: () => Date;
  /**
   * After the flip: why the re-mirror must wait for the copy-back of Zoho's edits into LAX
   * (`copyBackPending`), or null. Absent before 3b's wiring, as nothing ran live then.
   */
  flipPending?: () => Promise<string | null>;
};

/**
 * Whether a revert apply put back everything it had to: it finished, or it failed only after its
 * restore step completed with no error (a re-mirror refused). Such a revert closes the cut-over
 * cycle: the next apply starts a new one. A revert that failed in its restore step (or died, or
 * stopped before recording `restoreErrors`) did not, and the operator runs it again until it
 * does. The store's `journalOfCurrentCycle` applies the same rule in SQL.
 */
export function revertRestoreCompleted(run: {
  step: ZohoCatalogueMigrationStep;
  status: string;
  summary: Record<string, unknown>;
}): boolean {
  if (run.step !== "revert_apply") return false;
  if (run.status === "finished") return true;
  return run.status === "failed" && run.summary.restoreErrors === 0;
}

const same = (a: ZohoWriteValue | undefined, b: ZohoWriteValue | undefined) =>
  (a ?? null) === (b ?? null);

const targetKey = (t: Target) => (t.kind === "print_run" ? `run:${t.recordId}` : `ledger:${t.key}`);

/**
 * The fields the current cycle's applies blanked by the open conversion, from their write-ahead
 * journal (oldest first): for each, the value Zoho held before the first apply of the cycle that
 * planned to blank it, and whether that write reached Zoho. Every journalled write counts,
 * whatever happened to the rest of its run (a later step that failed, a crash before the report
 * line was written): the journal row was committed before the write was sent. A row left
 * `planned` (no answer recorded) is read against Zoho by the revert.
 */
export function restorationsOf(journal: readonly ZohoCatalogueJournalEntry[]): Restoration[] {
  const found = new Map<string, Restoration>();
  for (const entry of journal) {
    const fields: readonly string[] =
      entry.targetKind === "print_run"
        ? OPEN_CONVERSION_FIELDS.printRun
        : OPEN_CONVERSION_FIELDS.ledger;
    if (!fields.includes(entry.field) || !entry.targetRef) continue;
    // Only a value blanked by the conversion; a blank filled is LAX's and stays.
    if (entry.before === null || entry.planned !== null) continue;
    const target: Target =
      entry.targetKind === "print_run"
        ? { kind: "print_run", recordId: entry.targetRef }
        : { kind: "ledger", key: entry.targetRef };
    const key = `${targetKey(target)}|${entry.field}`;
    const earlier = found.get(key);
    const write: RestorationWriteState =
      entry.state === "written" ? "written" : entry.state === "planned" ? "unknown" : "failed";
    // The value to put back is what Zoho held before the first write of the cycle that may have
    // landed (a later one saw the blank it wrote). A write Zoho refused changed nothing, so a
    // later write that landed supersedes its before value.
    const keepEarlier = earlier !== undefined && (earlier.write !== "failed" || write === "failed");
    found.set(key, {
      target,
      artworkId: keepEarlier ? earlier.artworkId : entry.laxArtworkId,
      field: entry.field,
      before: keepEarlier ? earlier.before : (entry.before as ZohoWriteValue),
      wrote: null,
      write: strongest(earlier?.write, write),
    });
  }
  return [...found.values()];
}

/** A write any apply made counts; one with no answer counts over one that failed. */
function strongest(
  a: RestorationWriteState | undefined,
  b: RestorationWriteState,
): RestorationWriteState {
  if (a === "written" || b === "written") return "written";
  if (a === "unknown" || b === "unknown") return "unknown";
  return "failed";
}

/**
 * The rollback of the cut-over before the flip (design 4.3, "between step 5 and step 9"): puts
 * back, explicitly, every numbered field the open conversion blanked, then replays the print group
 * mirror (live) for every main run so Zoho holds LAX's counts and plan again, then checks the put
 * back fields against their pre-apply values. `dryRun` lists all of it, including Zoho edits made
 * since the apply that the apply would overwrite, and writes nothing. Run again, it finds nothing
 * left to put back and the mirror finds every group in sync.
 */
export class CatalogueRevertService {
  private readonly now: () => Date;

  constructor(private readonly deps: CatalogueRevertDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async dryRun(): Promise<RevertSummary> {
    return this.run("revert_dry_run", null);
  }

  /**
   * One at a time: refused while an apply or another revert apply holds the cut-over lock.
   * Refused, writing nothing, unless the running worker runs the group mirror live again (the
   * shadow lifted) and its inbound print sync is not live, so nothing undoes the revert behind it.
   */
  async apply(): Promise<RevertSummary> {
    const locked = await this.deps.lock.tryWithLock(async () => {
      const abandoned = await this.deps.report.abandonRunning(
        ["migrate_apply", "revert_apply"],
        this.now(),
      );
      if (abandoned.length > 0) {
        this.deps.log.warn(
          { abandoned },
          "catalogue cut-over runs left running by a process that ended were marked failed",
        );
      }
      const refusal =
        (await this.deps.guard("revert_apply")) ?? (await this.deps.flipPending?.()) ?? null;
      return this.run("revert_apply", refusal);
    });
    if (locked.acquired) return locked.value;
    return this.run(
      "revert_apply",
      "Another apply or revert apply of the catalogue cut-over is running: wait for it to finish, then run this again",
    );
  }

  private async run(step: RevertSummary["step"], refusal: string | null): Promise<RevertSummary> {
    const startedAt = this.now();
    const runId = `${step === "revert_dry_run" ? "revert:dry_run" : "revert:apply"}:${startedAt.toISOString()}`;
    const { report } = this.deps;
    await report.startRun({ runId, step, startedAt });
    // Set once the restore step has run: a later throw still records how it went.
    let restoreErrors: number | null = null;
    const summary: RevertSummary = {
      runId,
      step,
      status: "finished",
      restorations: {
        to_restore: 0,
        zoho_edited_since_apply: 0,
        already_restored: 0,
        record_gone: 0,
        never_written: 0,
      },
      remirror: { wouldWrite: 0, wrote: 0, inSync: 0, skipped: 0, failed: 0 },
    };
    try {
      if (refusal) {
        summary.status = "refused";
        summary.refusal = refusal;
        await this.finish(summary);
        this.deps.log.warn({ runId, refusal }, "catalogue revert refused; nothing written");
        return summary;
      }
      const apply = step === "revert_apply";
      const restorations = restorationsOf(await report.journalOfCurrentCycle());
      const stateByField = new Map<string, RestorationState>();
      const outcomes: ZohoCatalogueMigrationOutcomeInput[] = [];

      // 1. Put back what the open conversion blanked (listing Zoho edits it overwrites).
      const byTarget = new Map<string, Restoration[]>();
      for (const r of restorations) {
        byTarget.set(targetKey(r.target), [...(byTarget.get(targetKey(r.target)) ?? []), r]);
      }
      for (const [key, fields] of byTarget) {
        const target = (fields[0] as Restoration).target;
        const current = await this.current(target);
        const states = fields.map((r) => ({ r, state: stateOf(r, current) }));
        for (const { r, state } of states) {
          summary.restorations[state] += 1;
          stateByField.set(`${key}|${r.field}`, state);
        }
        const write: ZohoWrite = {};
        for (const { r, state } of states) {
          if (state === "to_restore" || state === "zoho_edited_since_apply")
            write[r.field] = r.before;
        }
        let error: string | null = null;
        if (apply && Object.keys(write).length > 0) {
          try {
            await this.restore(target, write);
          } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
          }
        }
        outcomes.push({
          subject: `restore:${key}`,
          class: null,
          finding: REVERT_LINES.restore,
          laxArtworkId: fields[0]?.artworkId ?? null,
          zohoRecordId: target.kind === "print_run" ? target.recordId : null,
          code: target.kind === "ledger" ? target.key : null,
          title: null,
          detail: {
            fields: states.map(({ r, state }) => ({
              field: r.field,
              before: r.before,
              wrote: r.wrote,
              write: r.write,
              zohoNow: current?.[r.field] ?? null,
              state,
            })),
            ...(apply ? { restored: write } : { wouldRestore: write }),
          },
          error,
        });
      }

      if (apply) {
        restoreErrors = outcomes.filter((o) => o.error).length;
        summary.restoreErrors = restoreErrors;
      }

      // 2. Replay the group mirror for every main run: Zoho gets LAX's plan and counts again.
      const mains = (await this.deps.lax.runs()).filter((run) => run.role === "main");
      for (const run of mains) {
        const line = apply
          ? await this.remirror(run.artworkId, summary)
          : await this.previewRemirror(run.artworkId, summary);
        outcomes.push({
          subject: `remirror:${run.artworkId}`,
          class: null,
          finding: REVERT_LINES.remirror,
          laxArtworkId: run.artworkId,
          zohoRecordId: null,
          code: line.code,
          title: run.title,
          detail: line.detail,
          error: line.error,
        });
      }

      // 3. Check what was put back against the values Zoho held before the apply.
      if (apply) {
        let mismatches = 0;
        for (const [key, fields] of byTarget) {
          const target = (fields[0] as Restoration).target;
          const current = await this.current(target);
          // A field the apply never wrote (Zoho's own edit) or a record gone is not checked.
          const differing = fields
            .filter((r) => {
              const state = stateByField.get(`${key}|${r.field}`);
              return state !== "never_written" && state !== "record_gone";
            })
            .filter((r) => !same(current?.[r.field], r.before))
            .map((r) => ({
              field: r.field,
              before: r.before,
              zohoNow: current?.[r.field] ?? null,
            }));
          mismatches += differing.length;
          const entry = outcomes.find((o) => o.subject === `restore:${key}`);
          if (entry)
            entry.detail = {
              ...entry.detail,
              check: { matchesBefore: differing.length === 0, differing },
            };
        }
        summary.checkMismatches = mismatches;
      }

      await report.record(runId, step, outcomes, this.now());
      if (outcomes.some((o) => o.error)) summary.status = "failed";
      await this.finish(summary);
      this.deps.log.info({ runId, summary }, "catalogue revert finished");
      return summary;
    } catch (error) {
      await report.finishRun(runId, {
        status: "failed",
        finishedAt: this.now(),
        summary: {
          error: error instanceof Error ? error.message : String(error),
          ...(restoreErrors !== null ? { restoreErrors } : {}),
        },
      });
      throw error;
    }
  }

  private async current(target: Target): Promise<ZohoWrite | null> {
    if (target.kind === "print_run") {
      const record = await this.deps.zoho.printRun(target.recordId);
      return record ? toMigrationZohoRunFields(record) : null;
    }
    const ledger = await this.deps.zoho.ledgerByKey(target.key);
    return ledger ? toMigrationZohoLedgerFields(ledger) : null;
  }

  private async restore(target: Target, write: ZohoWrite): Promise<void> {
    if (target.kind === "print_run") await this.deps.zoho.updatePrintRun(target.recordId, write);
    else await this.deps.zoho.upsertLedger({ ...write, LAX_Mirror_Key: target.key });
  }

  private async remirror(
    artworkId: string,
    summary: RevertSummary,
  ): Promise<{ code: string | null; detail: Record<string, unknown>; error: string | null }> {
    const result: CrmSyncResult = await this.deps.groups.deliver(artworkId);
    if (result.outcome === "success") summary.remirror.wrote += 1;
    else if (result.outcome === "skipped" && result.reason === GROUP_MIRROR_SKIP.alreadyInSync) {
      summary.remirror.inSync += 1;
    } else if (result.outcome === "skipped") summary.remirror.skipped += 1;
    else summary.remirror.failed += 1;
    const error =
      result.outcome === "fatal" || result.outcome === "retry" ? errorText(result.error) : null;
    return {
      code: result.outcome === "success" ? (result.providerReference ?? null) : null,
      detail: {
        outcome: result.outcome,
        ...(result.outcome === "skipped" ? { reason: result.reason } : {}),
      },
      error,
    };
  }

  private async previewRemirror(
    artworkId: string,
    summary: RevertSummary,
  ): Promise<{ code: string | null; detail: Record<string, unknown>; error: string | null }> {
    const preview = await this.deps.groups.preview(artworkId);
    if (!preview.planned) {
      const result = preview.result;
      summary.remirror.skipped += 1;
      return {
        code: null,
        detail: {
          outcome: result.outcome,
          ...(result.outcome === "skipped" ? { reason: result.reason } : {}),
        },
        error:
          result.outcome === "fatal" || result.outcome === "retry" ? errorText(result.error) : null,
      };
    }
    const changes = Object.keys(preview.wouldWrite).length;
    if (changes > 0) summary.remirror.wouldWrite += 1;
    else summary.remirror.inSync += 1;
    return { code: preview.code, detail: { wouldWrite: preview.wouldWrite }, error: null };
  }

  private async finish(summary: RevertSummary): Promise<void> {
    const { runId, step: _step, status, ...rest } = summary;
    await this.deps.report.finishRun(runId, {
      status,
      finishedAt: this.now(),
      summary: rest as Record<string, unknown>,
    });
  }
}

function stateOf(r: Restoration, current: ZohoWrite | null): RestorationState {
  if (!current) return "record_gone";
  const now = current[r.field] ?? null;
  if (same(now, r.before)) return "already_restored";
  if (same(now, r.wrote)) return "to_restore";
  return r.write === "failed" ? "never_written" : "zoho_edited_since_apply";
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
