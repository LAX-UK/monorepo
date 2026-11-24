import {
  type MigrationLaxRun,
  type RunOffer,
  type ZohoWrite,
  deriveRunRef,
  ledgerMirrorKey,
  liveLedgerWrite,
  printCodeForOriginal,
  runOfferOf,
  runSaleWrite,
  skuOfferRefusal,
} from "@auction/artwork-register-contracts";
import type { IZohoCatalogueRecordLock } from "@auction/persistence/interfaces";
import type { Logger } from "pino";
import { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import type {
  CatalogueMigrationLaxReader,
  CatalogueMigrationZoho,
} from "../catalogue/migration/migration-ports.js";
import { groupSold, planWrite, readCheckboxes } from "./plan-order.js";
import type { ZohoOrderRecords } from "./zoho-order-modules.js";

/**
 * The order mirror's catalogue-master step (design 1.3, 1.4, 1.5 and 4.4; PR 3c), behind
 * `ZOHO_ORDER_MIRROR_CATALOGUE_MODE`. `dry_run` reads and logs only and never changes how an
 * order is delivered; `live` writes.
 */
export type OrderRunFactsMode = "dry_run" | "live";

/** A main or companion run of a print sold on an order, as Zoho keys it. */
export type OrderRun = {
  /** The run's LAX Shop listing. */
  listingArtworkId: string;
  role: "main" | "companion";
  /** The main run's print group ID (a companion's SKUs use it too). */
  printGroupId: string;
  /** How the run's `Print_Products` record is found: its group ID, or its `LAX_Run_Ref`. */
  keyField: "Print_Group_ID" | "LAX_Run_Ref";
  key: string;
  /** `group:{Print_Group_ID}` or `run:{LAX_Run_Ref}`. */
  ledgerKey: string;
  /** The run's own `Print_Products` record (a companion's, not its main run's). */
  recordId: string;
  /** What Zoho says the run may be sold as; null when Zoho does not define it yet. */
  offer: RunOffer | null;
  /**
   * What LAX applied and sells the run as (its listing's size, paper and frames); null when LAX
   * has no code for its size or paper. A Zoho change the catalogue sync holds (design 3.1) is not
   * in LAX yet, so a sale of what LAX still applies is never refused for it.
   */
  laxOffer: RunOffer | null;
};

/** Why a print's run is not one this step keeps (a proof, a set-apart listing, no register row). */
export type NotAnOrderRun = { run: null; problem: string | null };

export type OrderRunFactsDeps = {
  /** The migration's own read of a run, so the mirror counts exactly what the cut-over counted. */
  lax: Pick<CatalogueMigrationLaxReader, "run">;
  zoho: Pick<
    CatalogueMigrationZoho,
    "printRun" | "ledgerByKey" | "updatePrintRun" | "upsertLedger"
  >;
  /** The order mirror's keyed reads, for the record id and the `Print_Sold` checkbox. */
  records: Pick<ZohoOrderRecords, "find">;
  /** The live inbound sync's per-record lock: the two LAX writers of a run never interleave. */
  lock: IZohoCatalogueRecordLock;
  mode: OrderRunFactsMode;
  log: Pick<Logger, "info" | "warn">;
};

/** Zoho holds no record yet for something the run's facts hang from; a later try may find it. */
function notYetInZoho(what: string): CrmGatewayError {
  return new CrmGatewayError({
    code: `${what}_not_in_zoho`,
    message: `The ${what.replaceAll("_", " ")} is not in Zoho yet`,
    status: 503,
    retryable: true,
  });
}

/** The live inbound sync holds the run's record right now; the delivery is retried. */
function recordBusy(recordId: string): CrmGatewayError {
  return new CrmGatewayError({
    code: "catalogue_record_busy",
    message: `Print_Products ${recordId} is being applied by the catalogue sync; retried`,
    status: 503,
    retryable: true,
  });
}

/** The offer LAX applied to the run's listing, as a SKU check reads it; null without codes. */
function laxOfferOf(printGroupId: string, lax: MigrationLaxRun): RunOffer | null {
  if (!lax.size || !lax.paper) return null;
  return { printGroupId, size: lax.size, paper: lax.paper, frames: lax.frames };
}

/** The run's offer on its `Print_Products` record (design 1.5), read with the record's id. */
const OFFER_COLUMNS = ["Print_Size", "Print_Paper", "Frames_Offered"] as const;

const textOf = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** The `Print_Products` checkbox read back with the record, compared as a boolean. */
const SOLD_COLUMNS = ["Print_Sold"] as const;

/**
 * Keeps a run's LAX-owned sale facts current in Zoho from LAX's orders (design 4.4, PR 3c): on its
 * `Print_Products` record `LAX_First_Sale`, `LAX_Highest_Number_Allocated`, `LAX_Allocated_*`
 * (`runSaleWrite`, the same pairs the migration and the live write-back use) and the `Print_Sold`
 * checkbox; on its `Edition_Ledgers` record the actuals and `Held_For_Collector`
 * (`liveLedgerWrite`, the migration's own ledger plan). Companion runs get their own record and
 * ledger (`run:{LAX_Run_Ref}`), so a companion's sales are no longer left out.
 *
 * Every write compares with Zoho first, so a run already in step writes nothing, and the facts are
 * read from LAX as they are when the step runs, so a repeated, late or out-of-order event writes
 * nothing stale. Live, the read, compare and write happen under the catalogue sync's lock on the
 * run's record: the sync's write-back and this step are the only writers of these fields and they
 * can never interleave. A record the sync holds is retried, never waited for.
 */
export class OrderRunFacts {
  constructor(private readonly deps: OrderRunFactsDeps) {}

  get mode(): OrderRunFactsMode {
    return this.deps.mode;
  }

  /**
   * The run a listing sells, with its Zoho record and offer. A proof or set-apart listing, or a
   * run whose original is not in the register, is not one (`run: null`). Live, a run with no
   * Zoho record yet is retried (the catalogue sync creates it); in a dry run it is logged.
   */
  async resolve(listingArtworkId: string): Promise<{ run: OrderRun } | NotAnOrderRun> {
    const lax = await this.deps.lax.run(listingArtworkId);
    if (!lax?.original.stockCode) return { run: null, problem: null };
    let printGroupId: string;
    try {
      printGroupId = printCodeForOriginal(lax.original.stockCode);
    } catch (error) {
      return { run: null, problem: error instanceof Error ? error.message : String(error) };
    }
    const keyed = this.keyOf(lax, printGroupId);
    if ("problem" in keyed) return { run: null, problem: keyed.problem };
    // One read finds the record and its offer; the facts are read again under the lock.
    const found = await this.deps.records.find(
      "Print_Products",
      keyed.keyField,
      keyed.key,
      OFFER_COLUMNS,
    );
    if (!found) {
      if (this.deps.mode === "live") throw notYetInZoho("print_run");
      this.deps.log.info(
        { listingArtworkId, [keyed.keyField]: keyed.key },
        "order mirror catalogue step: the run has no Print_Products record yet",
      );
      return { run: null, problem: null };
    }
    return {
      run: {
        listingArtworkId,
        role: lax.role,
        printGroupId,
        keyField: keyed.keyField,
        key: keyed.key,
        ledgerKey: keyed.ledgerKey,
        recordId: found.id,
        offer: runOfferOf(printGroupId, {
          printSize: textOf(found.fields.Print_Size),
          printPaper: textOf(found.fields.Print_Paper),
          framesOffered: Array.isArray(found.fields.Frames_Offered)
            ? (found.fields.Frames_Offered as string[])
            : [],
        }),
        laxOffer: laxOfferOf(printGroupId, lax),
      },
    };
  }

  private keyOf(
    lax: MigrationLaxRun,
    printGroupId: string,
  ): { keyField: OrderRun["keyField"]; key: string; ledgerKey: string } | { problem: string } {
    if (lax.role === "main") {
      return {
        keyField: "Print_Group_ID",
        key: printGroupId,
        ledgerKey: ledgerMirrorKey({ role: "main", printGroupId }),
      };
    }
    // The reference was written once from the size and paper, which are fixed from then on (1.3).
    const runRef = deriveRunRef(printGroupId, lax.size ?? "", lax.paper ?? "");
    if (!runRef) return { problem: "the companion run's size or paper has no SKU code" };
    return {
      keyField: "LAX_Run_Ref",
      key: runRef,
      ledgerKey: ledgerMirrorKey({ role: "companion", runRef }),
    };
  }

  /**
   * Why a SKU may not be written for the run the first time, or null (design 1.5). The caller asks
   * only before the SKU's `Print_SKUs` record exists: a SKU already sold stays, whatever the offer
   * says now (3.1: existing reservations complete). Every part must be in the run's Zoho offer or
   * in the offer LAX applied: a change the catalogue sync holds leaves LAX's applied value in
   * force (3.1), so it never refuses a sale LAX was allowed to make. A run neither side defines an
   * offer for is refused: Zoho is the master for which SKUs may exist.
   */
  skuProblem(run: OrderRun, sku: string): string | null {
    if (!run.offer && !run.laxOffer) {
      return `the run's offer is not in Zoho (Print_Size and Print_Paper on ${run.key}), so SKU ${sku} is not written`;
    }
    const laxRefusal = run.laxOffer ? skuOfferRefusal(sku, run.laxOffer) : "not_a_sku";
    if (laxRefusal === null) return null;
    const refusal = run.offer ? skuOfferRefusal(sku, run.offer) : laxRefusal;
    return refusal ? `SKU ${sku} is outside the run's Zoho offer (${refusal})` : null;
  }

  /**
   * Brings the run's sale facts in Zoho into line with LAX; answers how many records it wrote (in
   * a dry run, would write). Live, under the run's record lock.
   */
  async mirror(run: OrderRun): Promise<number> {
    if (this.deps.mode === "dry_run") return this.mirrorUnlocked(run);
    const locked = await this.deps.lock.tryWithRecordLock("Print_Products", run.recordId, () =>
      this.mirrorUnlocked(run),
    );
    if (!locked.acquired) throw recordBusy(run.recordId);
    return locked.value;
  }

  private async mirrorUnlocked(run: OrderRun): Promise<number> {
    // Read inside the lock: what the sync wrote last is what this compares with.
    const lax = await this.deps.lax.run(run.listingArtworkId);
    if (!lax) return 0;
    const [record, sold, ledger] = [
      await this.deps.zoho.printRun(run.recordId),
      await this.deps.records.find("Print_Products", run.keyField, run.key, SOLD_COLUMNS),
      await this.deps.zoho.ledgerByKey(run.ledgerKey),
    ];
    if (!record || !sold || sold.id !== run.recordId) {
      // The record was deleted or re-keyed since it was found: the next try finds it again.
      throw notYetInZoho("print_run");
    }
    let writes = 0;

    if (!ledger) {
      // The catalogue sync creates the run's ledger (design 4.4); only it decides when.
      if (this.deps.mode === "live") throw notYetInZoho("edition_ledger");
      this.deps.log.info(
        { ledgerKey: run.ledgerKey },
        "order mirror catalogue step: no ledger yet",
      );
    } else {
      const { write, before } = liveLedgerWrite(lax, run.ledgerKey, run.recordId, ledger);
      if (write) {
        writes += 1;
        await this.write("Edition_Ledgers", ledger.id, write, before, () =>
          this.deps.zoho.upsertLedger({ ...write, LAX_Mirror_Key: run.ledgerKey }),
        );
      }
    }

    const soldWrite = planWrite(groupSold(lax.actuals), readCheckboxes(sold, SOLD_COLUMNS));
    const runWrite: ZohoWrite = {
      ...(runSaleWrite(lax, record) ?? {}),
      ...((soldWrite as ZohoWrite | null) ?? {}),
    };
    if (Object.keys(runWrite).length > 0) {
      writes += 1;
      await this.write("Print_Products", run.recordId, runWrite, null, () =>
        this.deps.zoho.updatePrintRun(run.recordId, runWrite),
      );
    }
    return writes;
  }

  private async write(
    module: "Print_Products" | "Edition_Ledgers",
    recordId: string,
    fields: ZohoWrite,
    before: ZohoWrite | null,
    apply: () => Promise<unknown>,
  ): Promise<void> {
    if (this.deps.mode === "dry_run") {
      this.deps.log.info(
        { module, recordId, fields, ...(before ? { before } : {}) },
        "order mirror catalogue step would update, nothing written",
      );
      return;
    }
    await apply();
  }
}
