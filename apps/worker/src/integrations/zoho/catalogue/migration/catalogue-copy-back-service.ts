import {
  type MigrationZohoRun,
  printCatalogueFieldsOf,
  runRoleFromZoho,
} from "@auction/artwork-register-contracts";
import type {
  IArtworkRegisterReader,
  IZohoCatalogueHoldStore,
  IZohoCatalogueMigrationReport,
  IZohoCutoverLock,
  ZohoCatalogueMigrationOutcomeInput,
} from "@auction/persistence/interfaces";
import type { Logger } from "pino";
import { assessPrintRun } from "../assess-print-run.js";
import type { PrintCatalogueShop } from "../catalogue-live-apply.js";
import type { CataloguePrintRun, CatalogueSiblingRun } from "../catalogue-records.js";
import { readPrintRunLaxContext } from "../print-run-lax-context.js";
import type { PrintRunLaxFactsReader } from "../print-run-lax-facts.js";
import type { CutoverGuardStep } from "./cutover-guard.js";
import type { CatalogueMigrationZoho } from "./migration-ports.js";

/** What happened to one run in the copy-back. */
export type CopyBackLine =
  /** LAX Shop's listing now holds Zoho's values (apply), or would (dry run). */
  | "copied"
  /** The listing already matched Zoho. */
  | "in_step"
  /**
   * An open hold, or a hold the live sync's assessment would make now (a price below the floor, a
   * plan fixed by sales, ...): LAX never took, or would not take, Zoho's value, so it is not copied.
   */
  | "held_not_copied"
  /** LAX Shop's rules refused the values; the listing keeps LAX's. */
  | "refused"
  /** No LAX Shop listing for the run (nothing to copy into). */
  | "no_listing"
  /** The run cannot be read (unknown codes, no plan). */
  | "not_readable"
  | "failed";

export type CopyBackSummary = {
  runId: string;
  step: "copy_back_dry_run" | "copy_back_apply";
  status: "finished" | "refused" | "failed";
  lines: Record<CopyBackLine, number>;
  refusal?: string;
};

export type CatalogueCopyBackDeps = {
  zoho: Pick<CatalogueMigrationZoho, "printRuns">;
  listings: Pick<PrintRunLaxFactsReader, "listingFor" | "sales">;
  /** The register, so each run is assessed as the live sync assesses it. */
  register: Pick<IArtworkRegisterReader, "findById" | "findByZohoProductId">;
  shop: PrintCatalogueShop;
  holds: Pick<IZohoCatalogueHoldStore, "openFor">;
  report: IZohoCatalogueMigrationReport;
  lock: IZohoCutoverLock;
  guard: (step: CutoverGuardStep) => Promise<string | null>;
  log: Pick<Logger, "info" | "warn">;
  now?: () => Date;
};

const EMPTY: Record<CopyBackLine, number> = {
  copied: 0,
  in_step: 0,
  held_not_copied: 0,
  refused: 0,
  no_listing: 0,
  not_readable: 0,
  failed: 0,
};

/**
 * The revert after the flip, first half (design 4.3, "after step 9"): copies the Zoho-owned print
 * fields of every linked run back into LAX Shop's listing, only where they differ, through the same
 * LAX Shop route as the live sync, with the reason `reverted_from_zoho_master` in the listing's
 * history. Edits made in Zoho after the flip are so kept. A run with an open hold is not copied
 * (LAX never took that value), and neither is a run the live sync's pure assessment
 * (`assessPrintRun`) would hold now: runs never assessed live (off the canary list, or edited after
 * the sync was turned off) get the same rules, so the copy-back never writes what the sync would
 * have held. `--dry-run` asks LAX Shop to answer and roll back.
 *
 * `--apply` is refused unless the running worker's inbound print sync is not live and its print
 * group mirror is still shadowed; afterwards the operator lifts the shadow and runs the revert,
 * whose re-mirror then writes LAX's values (now Zoho's) back. Idempotent: run again, every run is
 * `in_step`.
 */
export class CatalogueCopyBackService {
  private readonly now: () => Date;

  constructor(private readonly deps: CatalogueCopyBackDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  dryRun(): Promise<CopyBackSummary> {
    return this.run("copy_back_dry_run", null);
  }

  async apply(): Promise<CopyBackSummary> {
    const locked = await this.deps.lock.tryWithLock(async () =>
      this.run("copy_back_apply", await this.deps.guard("copy_back_apply")),
    );
    if (locked.acquired) return locked.value;
    return this.run(
      "copy_back_apply",
      "Another apply or revert of the catalogue cut-over is running: wait for it to finish, then run this again",
    );
  }

  private async run(
    step: CopyBackSummary["step"],
    refusal: string | null,
  ): Promise<CopyBackSummary> {
    const startedAt = this.now();
    const runId = `copy_back:${step === "copy_back_apply" ? "apply" : "dry_run"}:${startedAt.toISOString()}`;
    const { report } = this.deps;
    await report.startRun({ runId, step, startedAt });
    const summary: CopyBackSummary = { runId, step, status: "finished", lines: { ...EMPTY } };
    if (refusal) {
      summary.status = "refused";
      summary.refusal = refusal;
      await this.finish(summary);
      this.deps.log.warn({ runId, refusal }, "catalogue copy-back refused; nothing written");
      return summary;
    }
    try {
      const dryRun = step === "copy_back_dry_run";
      const runs = await this.deps.zoho.printRuns();
      // Every run's siblings come from the same read: no Zoho call per run.
      const siblings = new Map<string, CatalogueSiblingRun[]>();
      for (const run of runs) {
        if (!run.linkedOriginalArtwork) continue;
        const list = siblings.get(run.linkedOriginalArtwork) ?? [];
        list.push({
          id: run.id,
          runRole: run.runRole,
          printSize: run.printSize,
          printPaper: run.printPaper,
        });
        siblings.set(run.linkedOriginalArtwork, list);
      }
      for (const run of runs) {
        const outcome = await this.copyRun(
          run,
          dryRun,
          run.linkedOriginalArtwork ? (siblings.get(run.linkedOriginalArtwork) ?? []) : [],
        );
        summary.lines[outcome.finding as CopyBackLine] += 1;
        await report.record(runId, step, [outcome], this.now());
      }
      if (summary.lines.failed > 0) summary.status = "failed";
    } catch (error) {
      summary.status = "failed";
      summary.refusal = error instanceof Error ? error.message : String(error);
    }
    await this.finish(summary);
    this.deps.log.info({ runId, lines: summary.lines }, "catalogue copy-back finished");
    return summary;
  }

  private async copyRun(
    run: MigrationZohoRun,
    dryRun: boolean,
    siblings: readonly CatalogueSiblingRun[],
  ): Promise<ZohoCatalogueMigrationOutcomeInput> {
    const line = (
      finding: CopyBackLine,
      detail: Record<string, unknown> = {},
      error: string | null = null,
      laxArtworkId: string | null = null,
    ): ZohoCatalogueMigrationOutcomeInput => ({
      subject: `zoho:${run.id}`,
      class: null,
      finding,
      laxArtworkId,
      zohoRecordId: run.id,
      code: run.runRef ?? run.printGroupId,
      title: run.name,
      detail,
      error,
    });
    const role = runRoleFromZoho(run.runRole);
    if (!role || !run.linkedOriginalArtwork) return line("not_readable");
    const listing = await this.deps.listings.listingFor({
      originalZohoId: run.linkedOriginalArtwork,
      role,
      printSize: run.printSize,
      printPaper: run.printPaper,
    });
    if (!listing) return line("no_listing");
    const held = await this.deps.holds.openFor("Print_Products", run.id);
    if (held.length > 0) {
      return line("held_not_copied", { holds: held.map((h) => h.reason) }, null, listing.artworkId);
    }
    // The run as the live sync would assess it now. The full read carries no Modified_Time, and
    // the copy-back reads the current version, so it is assessed as of now.
    const asRead: CataloguePrintRun = { ...run, modifiedAt: this.now() };
    const { assess } = await readPrintRunLaxContext(
      asRead,
      { register: this.deps.register, shop: this.deps.listings },
      { siblings, allowlisted: false },
    );
    const assessed = assessPrintRun(asRead, assess);
    if (assessed.outcome === "hold") {
      return line(
        "held_not_copied",
        { holds: assessed.holds.map((h) => h.reason), assessed: true },
        null,
        listing.artworkId,
      );
    }
    const fields = printCatalogueFieldsOf(
      {
        ...run,
        proofs: { ap: run.proofsAp, pp: run.proofsPp, hc: run.proofsHc, bat: run.proofsBat },
      },
      listing.title,
    );
    if (!fields) return line("not_readable", {}, null, listing.artworkId);
    const mainListing =
      role === "companion"
        ? await this.deps.listings.listingFor({
            originalZohoId: run.linkedOriginalArtwork,
            role: "main",
            printSize: null,
            printPaper: null,
          })
        : null;
    try {
      const answer = await this.deps.shop.apply({
        zohoRecordId: run.id,
        role,
        listingArtworkId: listing.artworkId,
        originalZohoId: run.linkedOriginalArtwork,
        mainListingArtworkId: mainListing?.artworkId ?? null,
        fields: fields.fields,
        reason: "reverted_from_zoho_master",
        createIfMissing: false,
        dryRun,
      });
      const finding: CopyBackLine =
        answer.outcome === "refused"
          ? "refused"
          : answer.outcome === "unchanged"
            ? "in_step"
            : "copied";
      return line(
        finding,
        { changed: answer.changed, refusal: answer.refusal },
        null,
        listing.artworkId,
      );
    } catch (error) {
      return line(
        "failed",
        {},
        error instanceof Error ? error.message : String(error),
        listing.artworkId,
      );
    }
  }

  private async finish(summary: CopyBackSummary): Promise<void> {
    const { runId, step: _step, status, ...rest } = summary;
    await this.deps.report.finishRun(runId, {
      status,
      finishedAt: this.now(),
      summary: rest as Record<string, unknown>,
    });
  }
}

/**
 * Why the revert (re-mirror) must wait for the copy-back: the inbound print sync applied Zoho's
 * values live after the last copy-back finished (or none has). Re-mirroring first would write
 * LAX's older values over Zoho edits made after the flip. Null when the revert may run.
 */
export function copyBackPending(input: {
  lastLiveAt: Date | null;
  lastCopyBack: { status: string; finishedAt: Date | null } | null;
}): string | null {
  if (!input.lastLiveAt) return null;
  const copied =
    input.lastCopyBack?.status === "finished" &&
    input.lastCopyBack.finishedAt !== null &&
    input.lastCopyBack.finishedAt.getTime() >= input.lastLiveAt.getTime();
  if (copied) return null;
  return "The inbound print sync ran live (the flip): copy Zoho's edits into LAX first with zoho:catalogue-master-revert --copy-back --apply (group mirror still shadowed), then lift the shadow and run the revert";
}
