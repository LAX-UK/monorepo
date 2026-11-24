import {
  type ArtworkRegisterEntry,
  StockCodeError,
  printCodeForOriginal,
} from "@auction/artwork-register-contracts";
import type { IArtworkRegisterRepository } from "@auction/persistence/interfaces";
import { GROUP_MIRROR_SKIP } from "@auction/types";
import type { Logger } from "pino";
import { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import type { CrmSyncResult } from "../../crm/crm-sync-result.js";
import {
  type PrintGroupFieldOptions,
  type ZohoPrintGroupState,
  planLedger,
  planPrintProduct,
  shadowDifferences,
  wantedPrintProduct,
} from "./plan-print-group.js";
import type { PrintGroupFacts, PrintGroupFactsReader } from "./print-group-facts.js";
import type { ZohoPrintModules } from "./zoho-print-modules.js";

export type PrintGroupMirrorDeps = {
  facts: PrintGroupFactsReader;
  register: Pick<
    IArtworkRegisterRepository,
    "findByZohoProductId" | "findByStockCode" | "issuePrintGroup"
  >;
  zoho: ZohoPrintModules;
  /**
   * `shadow` is the catalogue cut-over's shadow (design zoho-catalogue-master 4.3 step 3): like
   * `dry_run` it writes nothing and logs the comparison with Zoho, but it skips with its own reason.
   */
  mode: "dry_run" | "shadow" | "live";
  /** Which optional Zoho fields exist; the collector share's are off until the admin adds them. */
  fields?: PrintGroupFieldOptions;
  now: () => Date;
  log: Pick<Logger, "info" | "warn">;
};

/** A reason the group cannot be mirrored and cannot be put right by trying again. */
function fatal(code: string, message: string): CrmSyncResult {
  return {
    outcome: "fatal",
    error: new CrmGatewayError({ code, message, status: 409, retryable: false }),
  };
}

/**
 * Brings one prints listing's group into line: its Print_Products and Edition_Ledgers records in
 * Zoho, and its row in the artwork register under the code that mirrors its original
 * (`LAX-ORI-MP-GAC-26-0037` becomes `LAX-PRT-MP-GAC-26-0037`).
 *
 * Every step reads LAX and Zoho as they are now and writes only what differs, so an event that
 * arrives twice, late or out of order sends nothing it should not. Nothing is written to Zoho in
 * `dry_run`, and nothing is added to the register either, because the register row is keyed to the
 * Zoho record that does not exist yet.
 */
export class PrintGroupMirror {
  constructor(private readonly deps: PrintGroupMirrorDeps) {}

  /**
   * What the mirror would write for the listing now, field by field against Zoho, without writing:
   * the revert's dry run of the re-mirror (design zoho-catalogue-master 4.3, rollback).
   */
  async preview(
    printsArtworkId: string,
  ): Promise<
    | { planned: true; code: string; wouldWrite: Record<string, { lax: unknown; zoho: unknown }> }
    | { planned: false; result: CrmSyncResult }
  > {
    const prepared = await this.prepare(printsArtworkId);
    if ("result" in prepared) return { planned: false, result: prepared.result };
    const { code, facts, state, fields } = prepared;
    return {
      planned: true,
      code,
      wouldWrite: shadowDifferences(
        wantedPrintProduct(code, facts, fields),
        state.printProduct?.fields ?? null,
      ),
    };
  }

  /** The group the listing maps to and what Zoho holds for it, or why it is not mirrored. */
  private async prepare(printsArtworkId: string): Promise<
    | { result: CrmSyncResult }
    | {
        facts: PrintGroupFacts;
        original: ArtworkRegisterEntry;
        code: string;
        holder: ArtworkRegisterEntry | null;
        state: ZohoPrintGroupState;
        fields: PrintGroupFieldOptions;
      }
  > {
    const { facts: reader, register, zoho } = this.deps;
    const facts = await reader.read(printsArtworkId);
    if (!facts?.original) {
      return { result: { outcome: "skipped", reason: GROUP_MIRROR_SKIP.notAPrintOfAnOriginal } };
    }
    if (!facts.isMainRun) {
      // Proof and companion listings share their main run's original, so they would map to the
      // same group and overwrite its numbers with their own.
      this.deps.log.info({ printsArtworkId }, "print group left to the main run");
      return { result: { outcome: "skipped", reason: GROUP_MIRROR_SKIP.notTheMainRun } };
    }
    if (facts.otherMainRunsOnOriginal > 0) {
      // Two main runs from one original share a group code, so whichever wrote last would win.
      // Nothing is written until staff have settled which listing is the group.
      return {
        result: fatal(
          "original_has_several_main_runs",
          "More than one main-run listing is made from this original, so its print group cannot be mirrored",
        ),
      };
    }
    if (!facts.original.zohoProductId) {
      return { result: { outcome: "skipped", reason: GROUP_MIRROR_SKIP.originalNotInRegister } };
    }
    const original = await register.findByZohoProductId(facts.original.zohoProductId);
    if (original?.kind !== "original") {
      return { result: { outcome: "skipped", reason: GROUP_MIRROR_SKIP.originalNotInRegister } };
    }

    let code: string;
    try {
      code = printCodeForOriginal(original.stockCode);
    } catch (error) {
      if (!(error instanceof StockCodeError)) throw error;
      return { result: fatal("stock_code_unusable", error.message) };
    }
    // Checked before any Zoho write, so a clash can never overwrite another group's record.
    const holder = await register.findByStockCode(code);
    if (holder && holder.sourceOriginalId !== original.id) {
      return {
        result: fatal(
          "print_code_taken_by_other_original",
          `${code} already belongs to a print of a different original`,
        ),
      };
    }

    const state = await zoho.readGroup(code);
    const fields = this.deps.fields ?? { collectorShare: false };
    return { facts, original, code, holder, state, fields };
  }

  async deliver(printsArtworkId: string): Promise<CrmSyncResult> {
    const { register, zoho, mode } = this.deps;
    const prepared = await this.prepare(printsArtworkId);
    if ("result" in prepared) return prepared.result;
    const { facts, original, code, holder, state, fields } = prepared;
    const productWrite = planPrintProduct(code, facts, state, fields);
    if (mode !== "live") {
      // In shadow (the catalogue cut-over) this is the comparison with Zoho: what LAX would have
      // written, field by field, against what Zoho holds now. Zoho's edits show up here.
      const differences = shadowDifferences(
        wantedPrintProduct(code, facts, fields),
        state.printProduct?.fields ?? null,
      );
      this.deps.log.info(
        {
          printsArtworkId,
          code,
          printProductWrite: productWrite !== null,
          wouldWrite: differences,
          ledgerWrite: state.printProduct
            ? planLedger(code, facts, state, state.printProduct.id, fields) !== null
            : true,
          registerRow: holder === null,
        },
        "print group planned, nothing written",
      );
      return {
        outcome: "skipped",
        reason: mode === "shadow" ? GROUP_MIRROR_SKIP.shadowZohoMaster : GROUP_MIRROR_SKIP.dryRun,
      };
    }

    let wrote = 0;
    let printProductId = state.printProduct?.id ?? null;
    if (productWrite) {
      printProductId = await zoho.upsertPrintProduct(productWrite);
      wrote += 1;
    }
    // A missing record always has a write planned, so the id exists from here on.
    if (!printProductId) throw new Error("print_group_without_zoho_record");

    // The register row is keyed to the group's Zoho record, so it follows the record's creation.
    if (!holder) {
      const issued = await register.issuePrintGroup(
        original.id,
        {
          zohoProductId: printProductId,
          title: facts.title,
          medium: facts.medium,
          dimensions: facts.dimensions,
          year: facts.year,
          imageRefs: [],
          catalogueStatus: null,
        },
        "system",
        this.deps.now(),
      );
      if (!issued.ok && issued.reason !== "print_group_exists") {
        return fatal(issued.reason, issued.message);
      }
      wrote += issued.ok ? 1 : 0;
    }

    const ledgerWrite = planLedger(code, facts, state, printProductId, fields);
    if (ledgerWrite) {
      await zoho.upsertLedger(ledgerWrite);
      wrote += 1;
    }

    return wrote > 0
      ? { outcome: "success", providerReference: `Print_Products:${printProductId}` }
      : { outcome: "skipped", reason: GROUP_MIRROR_SKIP.alreadyInSync };
  }
}
