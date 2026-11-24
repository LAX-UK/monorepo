import { StockCodeError, printCodeForOriginal } from "@auction/artwork-register-contracts";
import type { IArtworkRegisterRepository } from "@auction/persistence/interfaces";
import { ORDER_MIRROR_SKIP } from "@auction/types";
import type { Logger } from "pino";
import { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import type { CrmSyncResult } from "../../crm/crm-sync-result.js";
import type {
  OrderFulfilmentFacts,
  OrderFulfilmentFactsReader,
  PrintLineFacts,
} from "./order-facts.js";
import type { NotAnOrderRun, OrderRun, OrderRunFacts } from "./order-run-facts.js";
import {
  type WriteRules,
  type ZohoFields,
  type ZohoRecordState,
  dispatchStatusOf,
  editionAssigned,
  framingJobRef,
  framingSpec,
  framingStatusOf,
  groupSold,
  holdsUnrankedStatus,
  ledgerCounts,
  parcelPrints,
  planWrite,
  printSkuOf,
  readCheckboxes,
  wantedPrintSku,
} from "./plan-order.js";
import { ledgerMirrorKey } from "./plan-print-group.js";
import type { OrderModule, ZohoOrderRecords } from "./zoho-order-modules.js";

/**
 * The Zoho fields LAX writes its own references into. Framing_Jobs and Dispatch_Fulfilments have
 * no field that names the LAX order, and neither has one for the prints in the parcel or the
 * framing details, so the owners add them and their API names are set here.
 */
export type OrderMirrorFields = {
  /** Holds the order reference, or the order and framing line, on the records LAX creates. */
  orderRef: string;
  /** Holds the framing option, its parts, the lead time and the due date. */
  framingSpec: string;
  /** Holds the prints in the parcel on the order's dispatch: each one's SKU and edition label. */
  dispatchPrints: string;
};

export type OrderMirrorDeps = {
  facts: OrderFulfilmentFactsReader;
  register: Pick<IArtworkRegisterRepository, "findByZohoProductId">;
  zoho: ZohoOrderRecords;
  fields: OrderMirrorFields;
  mode: "dry_run" | "live";
  /** Whether Edition_Ledgers has Held_For_Collector yet (ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS). */
  collectorShare?: boolean;
  /**
   * The catalogue-master step (`ZOHO_ORDER_MIRROR_CATALOGUE_MODE`, PR 3c); absent while `off`.
   * Live, it replaces the main-run ledger write below with the run's own facts (main and
   * companion), checks each SKU against the run's Zoho offer and links it to the run's record.
   * In a dry run it only logs, and the order is mirrored exactly as without it.
   */
  runFacts?: OrderRunFacts;
  log: Pick<Logger, "info" | "warn">;
};

export type OrderDeliveryOptions = {
  /**
   * False for an event that does not change which prints are on the order (a pick, a dispatch
   * step): a line that cannot be mirrored was already failed for staff when the order was paid or
   * the print swapped, so it is logged and the event is not failed a second time. Default true.
   */
  reportProblems?: boolean;
};

const SKU_COLUMNS = [
  "SKU",
  "Linked_Print_Product_Group",
  "Size",
  "Paper",
  "Frame",
  "Allocation_Bucket",
  "Edition_Type",
] as const;
const LEDGER_COLUMNS = [
  "Assigned_To_Client",
  "Assigned_To_Artist",
  "Assigned_To_LAX",
  "Print_Sold",
] as const;
/** What mirroring a print line leaves for its frame's job to hang from. */
type PrintOutcome = { problem: string | null; skuId: string | null; linkPending: boolean };

const GROUP_COLUMNS = ["Print_Sold"] as const;
/** Print_Products columns Zoho holds as checkboxes, read back and compared as booleans. */
const GROUP_CHECKBOXES = ["Print_Sold"] as const;

/** Zoho does not hold a record the order's records hang from yet; a later try may find it. */
function notYetInZoho(what: string): CrmGatewayError {
  return new CrmGatewayError({
    code: `${what}_not_in_zoho`,
    message: `The ${what.replaceAll("_", " ")} is not in Zoho yet`,
    status: 503,
    retryable: true,
  });
}

/**
 * Mirrors one order's print fulfilment to Zoho CRM, one way: each print's Print_SKUs record (one
 * per SKU, shared by every order of it), the group's sold counts on its ledger and whether any
 * sold on its Print_Products record, a Framing_Jobs record per frame sold, and the order's
 * Dispatch_Fulfilments record with the prints in the parcel. Staff do the work in LAX Admin;
 * this only keeps Zoho complete for reporting.
 *
 * Every event for the order runs the same pass over LAX and Zoho as they are now and writes only
 * what differs, so an event that arrives twice, late or out of order writes nothing stale; a status
 * is only ever moved forward. In `dry_run` it logs each write it would make and writes nothing.
 */
export class OrderMirror {
  constructor(private readonly deps: OrderMirrorDeps) {}

  async deliver(orderId: string, options: OrderDeliveryOptions = {}): Promise<CrmSyncResult> {
    const facts = await this.deps.facts.read(orderId);
    if (!facts) return { outcome: "skipped", reason: ORDER_MIRROR_SKIP.orderNotFound };
    if (!facts.paid) return { outcome: "skipped", reason: ORDER_MIRROR_SKIP.orderNotPaid };
    if (facts.prints.length === 0)
      return { outcome: "skipped", reason: ORDER_MIRROR_SKIP.noPrintsOnOrder };

    const pass = new OrderPass(this.deps, facts);
    const problems: string[] = [];
    for (const line of facts.prints) {
      const problem = await pass.mirrorLine(line);
      if (problem) problems.push(`${line.lineId}: ${problem}`);
    }
    await pass.mirrorRuns();
    await pass.mirrorDispatch();
    // A run the catalogue step could not keep yet (no record or ledger in Zoho, or the sync holds
    // it) is retried only now, after everything else on the order is written.
    pass.throwDeferred();

    const reportProblems = options.reportProblems ?? true;
    if (problems.length > 0 && reportProblems) {
      // The other lines are mirrored; these need staff to put the listing right.
      return {
        outcome: "fatal",
        error: new CrmGatewayError({
          code: "print_order_not_mirrored",
          message: `${facts.reference}: ${problems.join("; ")}`,
          status: 409,
          retryable: false,
        }),
      };
    }
    if (problems.length > 0) {
      this.deps.log.warn(
        { order: facts.reference, problems },
        "order mirror: prints still not mirrored, already failed for staff",
      );
    }
    if (this.deps.mode === "dry_run")
      return { outcome: "skipped", reason: ORDER_MIRROR_SKIP.dryRun };
    if (pass.wrote > 0) {
      return { outcome: "success", providerReference: `Order:${facts.reference}` };
    }
    return {
      outcome: "skipped",
      reason:
        problems.length > 0 ? ORDER_MIRROR_SKIP.printsNotMirrored : ORDER_MIRROR_SKIP.alreadyInSync,
    };
  }

  /**
   * Brings one run's sale facts into line from a listing event rather than an order (PR 3c): a
   * batch of open prints added, or the original sold and the held prints transferred to the
   * collector (`shop.editions.allocated`), both of which change `Held_For_Collector` with no order.
   * Answers how many records it wrote; 0 while the catalogue step is off, in a dry run, or when
   * the listing is not a main or companion run. A live failure is thrown, so the event is retried.
   */
  async deliverRun(listingArtworkId: string): Promise<number> {
    const runFacts = this.deps.runFacts;
    if (!runFacts) return 0;
    try {
      const resolved = await runFacts.resolve(listingArtworkId);
      if (resolved.run === null) return 0;
      const wrote = await runFacts.mirror(resolved.run);
      return runFacts.mode === "live" ? wrote : 0;
    } catch (error) {
      if (runFacts.mode === "live") throw error;
      this.deps.log.warn(
        { listingArtworkId, err: error },
        "order mirror catalogue step (dry run) could not read the run; nothing changes",
      );
      return 0;
    }
  }
}

/** One pass over one order; counts what it writes and reads each Zoho record at most once. */
class OrderPass {
  wrote = 0;
  /** The prints in the parcel, for the dispatch record. */
  private readonly parcel: { sku: string; edition: string | null }[] = [];
  private readonly ledgersDone = new Set<string>();
  /** The Print_SKUs record id of each SKU done in this pass; null in a dry run before it exists. */
  private readonly skusDone = new Map<string, string | null>();
  private readonly groups = new Map<string, Promise<ZohoRecordState | null>>();
  private readonly codes = new Map<string, Promise<string | null | { problem: string }>>();
  /** The catalogue step's run of each listing on the order, read once per pass. */
  private readonly runs = new Map<string, Promise<{ run: OrderRun } | NotAnOrderRun>>();
  /** The runs whose sale facts this pass brings into line, once each, after the lines. */
  private readonly runsToMirror = new Map<string, OrderRun>();
  /** The first live catalogue-step failure, thrown once the rest of the order is written. */
  private deferred: { error: unknown } | null = null;

  constructor(
    private readonly deps: OrderMirrorDeps,
    private readonly facts: OrderFulfilmentFacts,
  ) {}

  /** Mirrors one print line and its frame; answers why the print cannot be, or null. */
  async mirrorLine(line: PrintLineFacts): Promise<string | null> {
    const print = await this.mirrorPrint(line);
    // The frame is its own job: it is written even when the print could not be mirrored.
    if (line.framing) await this.mirrorFraming(line, line.framing, print);
    return print.problem;
  }

  /** The print's SKU, and for a main run print its ledger. */
  private async mirrorPrint(line: PrintLineFacts): Promise<PrintOutcome> {
    const unmirrored = (problem: string | null): PrintOutcome => ({
      problem,
      skuId: null,
      linkPending: false,
    });
    const code = await this.groupCodeOf(line);
    if (code === null) {
      // Prints of an original outside the register have no group in Zoho to hang from.
      this.deps.log.info({ orderLineId: line.lineId }, "print not of a registered original");
      return unmirrored(null);
    }
    if (typeof code !== "string") return unmirrored(code.problem);
    const group = await this.groupOf(code);
    const run = await this.runOf(line);
    if (run && "problem" in run) return unmirrored(run.problem);
    if (run && "deferred" in run) return this.pendingRun(line, code);
    // Live, the catalogue step keeps the run's facts (main and companion) instead of the ledger
    // write below; in a dry run both run and only the ledger write below writes.
    const catalogueLive = run !== null && this.deps.runFacts?.mode === "live";
    if (run) this.runsToMirror.set(run.listingArtworkId, run);

    // The ledger counts the run as LAX holds it now, so a refunded print lowers it too.
    if (!catalogueLive && line.isMainRun && !this.ledgersDone.has(code)) {
      this.ledgersDone.add(code);
      await this.mirrorLedger(code, line.printsArtworkId);
    }

    // A refunded print's SKU record stays for the other orders of it, and it left in no parcel.
    if (line.released) return unmirrored(null);

    const sku = printSkuOf(line, code);
    if (!sku.ok) return unmirrored(sku.reason);
    // A print sold is in its parcel whatever the run's offer says now: the dispatch record never
    // loses a print LAX still holds on the order.
    this.parcel.push({ sku: sku.value.sku, edition: editionAssigned(line) });
    const done = this.skusDone.get(sku.value.sku);
    if (done !== undefined) return { problem: null, skuId: done, linkPending: done === null };

    const printSku = await this.deps.zoho.find("Print_SKUs", "SKU", sku.value.sku, SKU_COLUMNS);
    // The offer is checked only when the SKU is first written (1.5); one already in Zoho stays.
    const offerProblem =
      run && !printSku ? this.deps.runFacts?.skuProblem(run, sku.value.sku) : null;
    if (offerProblem) {
      // Zoho defines which SKUs may exist (1.5): live, the line fails for staff, as a part that
      // does not map does; the order's other lines are still mirrored.
      if (catalogueLive) return unmirrored(offerProblem);
      this.deps.log.info(
        { order: this.facts.reference, orderLineId: line.lineId, problem: offerProblem },
        "order mirror catalogue step (dry run): this SKU would fail the order for staff",
      );
    }
    const skuId = await this.apply(
      "Print_SKUs",
      printSku,
      // Live, a SKU hangs from its own run's record (a companion's, not its main run's, 1.5).
      wantedPrintSku(sku.value, line, catalogueLive && run ? run.recordId : (group?.id ?? null)),
      "SKU",
    );
    this.skusDone.set(sku.value.sku, skuId);
    // In dry_run a SKU that does not exist yet has no id, so the job's link is only pending.
    return { problem: null, skuId, linkPending: skuId === null };
  }

  /**
   * The frame's Framing_Jobs record. A job is linked to the print's SKU when there is one; a print
   * whose SKU cannot be made (an original outside the register, a part that does not map) still
   * gets its job, unlinked, so framing stays complete in Zoho.
   */
  private async mirrorFraming(
    line: PrintLineFacts,
    framing: NonNullable<PrintLineFacts["framing"]>,
    print: PrintOutcome,
  ): Promise<void> {
    const { orderRef, framingSpec: specField } = this.deps.fields;
    const ref = framingJobRef(this.facts.reference, framing);
    const job = await this.deps.zoho.find("Framing_Jobs", orderRef, ref, [
      orderRef,
      "Status",
      "Edition_Assigned",
      "Linked_Print_SKU",
      specField,
    ]);
    const rules: WriteRules = { status: { field: "Status", rank: "framing" } };
    if (line.released || framing.released) {
      // A job already in Zoho for a refunded print or frame is no longer required; none is made.
      if (job) {
        const status = framingStatusOf(framing, line.released);
        await this.apply("Framing_Jobs", job, { Status: status }, orderRef, rules);
      }
      return;
    }
    await this.apply(
      "Framing_Jobs",
      job,
      {
        [orderRef]: ref,
        Linked_Print_SKU: print.skuId ? { id: print.skuId } : null,
        Edition_Assigned: editionAssigned(line),
        Status: framingStatusOf(framing, false),
        [specField]: framingSpec(framing),
      },
      orderRef,
      rules,
      print.linkPending ? ["Linked_Print_SKU"] : undefined,
    );
  }

  /**
   * A print whose run the catalogue step cannot read yet (live): it is in its parcel and its frame
   * keeps any SKU link it has, but its SKU and its run's facts wait for the retry, so nothing is
   * hung from the wrong record.
   */
  private pendingRun(line: PrintLineFacts, code: string): PrintOutcome {
    if (!line.released) {
      const sku = printSkuOf(line, code);
      if (sku.ok) this.parcel.push({ sku: sku.value.sku, edition: editionAssigned(line) });
    }
    return { problem: null, skuId: null, linkPending: true };
  }

  private defer(error: unknown): void {
    this.deferred ??= { error };
  }

  /** Throws the first live catalogue-step failure of the pass, so the delivery is retried. */
  throwDeferred(): void {
    if (this.deferred) throw this.deferred.error;
  }

  /**
   * The catalogue step's run of a print, or null when the step is off or the print's listing is
   * not a main or companion run (a proof or set-apart listing keeps today's path). Live, a run
   * that cannot be read yet is deferred: the rest of the order is written and the delivery then
   * retried. In a dry run nothing it reads changes the delivery.
   */
  private async runOf(
    line: PrintLineFacts,
  ): Promise<OrderRun | { problem: string } | { deferred: true } | null> {
    const runFacts = this.deps.runFacts;
    if (!runFacts) return null;
    let resolved = this.runs.get(line.printsArtworkId);
    if (!resolved) {
      resolved = runFacts.resolve(line.printsArtworkId);
      this.runs.set(line.printsArtworkId, resolved);
    }
    try {
      const found = await resolved;
      if (found.run !== null) return found.run;
      const { problem } = found as NotAnOrderRun;
      if (problem === null) return null;
      if (runFacts.mode === "live") return { problem };
      this.deps.log.info(
        { order: this.facts.reference, orderLineId: line.lineId, problem },
        "order mirror catalogue step (dry run): this print's run cannot be kept",
      );
      return null;
    } catch (error) {
      if (runFacts.mode === "live") {
        this.defer(error);
        return { deferred: true };
      }
      this.deps.log.warn(
        { order: this.facts.reference, orderLineId: line.lineId, err: error },
        "order mirror catalogue step (dry run) could not read the run; nothing changes",
      );
      return null;
    }
  }

  /** Each run sold on the order, its sale facts brought into line once (catalogue step). */
  async mirrorRuns(): Promise<void> {
    const runFacts = this.deps.runFacts;
    if (!runFacts) return;
    for (const run of this.runsToMirror.values()) {
      if (runFacts.mode === "live") {
        // One run's failure never stops the order's other runs, framing or dispatch.
        try {
          this.wrote += await runFacts.mirror(run);
        } catch (error) {
          this.defer(error);
        }
        continue;
      }
      try {
        await runFacts.mirror(run);
      } catch (error) {
        this.deps.log.warn(
          { order: this.facts.reference, run: run.key, err: error },
          "order mirror catalogue step (dry run) could not compare the run; nothing changes",
        );
      }
    }
  }

  async mirrorDispatch(): Promise<void> {
    const { fulfilment, anyPackConfirmed, reference } = this.facts;
    if (!fulfilment) return;
    const { orderRef: ref, dispatchPrints } = this.deps.fields;
    const current = await this.deps.zoho.find("Dispatch_Fulfilments", ref, reference, [
      ref,
      "Status",
      "Courier",
      "Tracking_Number",
      dispatchPrints,
    ]);
    const status = dispatchStatusOf(fulfilment, anyPackConfirmed);
    // Nothing is made in Zoho before there is a parcel to prepare.
    if (!current && !status) return;
    await this.apply(
      "Dispatch_Fulfilments",
      current,
      {
        [ref]: reference,
        Status: status,
        Courier: fulfilment.carrier?.trim() || null,
        Tracking_Number: fulfilment.trackingNumber?.trim() || null,
        [dispatchPrints]: parcelPrints(this.parcel),
      },
      ref,
      {
        status: { field: "Status", rank: "dispatch" },
        // LAX Admin is where these are recorded; one blanked there is cleared in Zoho too.
        clears: ["Courier", "Tracking_Number", dispatchPrints],
      },
    );
  }

  /** The run's sold counts and total on the group's ledger, and on the group whether any sold. */
  private async mirrorLedger(code: string, printsArtworkId: string): Promise<void> {
    const collectorShare = this.deps.collectorShare === true;
    const ledger = await this.deps.zoho.find(
      "Edition_Ledgers",
      "LAX_Mirror_Key",
      ledgerMirrorKey(code),
      collectorShare ? [...LEDGER_COLUMNS, "Held_For_Collector"] : LEDGER_COLUMNS,
    );
    if (!ledger) {
      // The print group mirror makes the ledger; only it decides the record's key and total.
      if (this.deps.mode === "live") throw notYetInZoho("edition_ledger");
      this.deps.log.info({ code }, "edition ledger to be mirrored with its group");
      return;
    }
    const sales = await this.deps.facts.runSales(printsArtworkId);
    await this.apply(
      "Edition_Ledgers",
      ledger,
      ledgerCounts(sales, { collectorShare }),
      "LAX_Mirror_Key",
    );
    const group = await this.groupOf(code);
    if (group) {
      await this.apply("Print_Products", group, groupSold(sales), "Print_Group_ID");
    }
  }

  /** The group's Print_Products record; in `live` its absence is retried. */
  private groupOf(code: string): Promise<ZohoRecordState | null> {
    let group = this.groups.get(code);
    if (!group) {
      group = this.deps.zoho
        .find("Print_Products", "Print_Group_ID", code, GROUP_COLUMNS)
        .then((found) => {
          if (!found && this.deps.mode === "live") throw notYetInZoho("print_group");
          return found && readCheckboxes(found, GROUP_CHECKBOXES);
        });
      this.groups.set(code, group);
    }
    return group;
  }

  /** The print's group code, null when its original is not registered, or why it cannot be. */
  private groupCodeOf(line: PrintLineFacts): Promise<string | null | { problem: string }> {
    const productId = line.originalZohoProductId;
    if (!productId) return Promise.resolve(null);
    let code = this.codes.get(productId);
    if (!code) {
      code = this.lookUpGroupCode(productId);
      this.codes.set(productId, code);
    }
    return code;
  }

  private async lookUpGroupCode(productId: string): Promise<string | null | { problem: string }> {
    const original = await this.deps.register.findByZohoProductId(productId);
    if (original?.kind !== "original") return null;
    try {
      return printCodeForOriginal(original.stockCode);
    } catch (error) {
      if (!(error instanceof StockCodeError)) throw error;
      return { problem: error.message };
    }
  }

  /**
   * Writes what differs, or in `dry_run` logs it; answers the record's id, null if not made. A new
   * record is matched on `matchOn`, so one another delivery made meanwhile is updated, not doubled.
   */
  private async apply(
    module: OrderModule,
    current: ZohoRecordState | null,
    wanted: ZohoFields,
    matchOn: string,
    rules: WriteRules = {},
    pendingFields?: string[],
  ): Promise<string | null> {
    if (rules.status && holdsUnrankedStatus(current, rules.status)) {
      this.deps.log.warn(
        {
          order: this.facts.reference,
          module,
          recordId: current?.id ?? null,
          status: current?.fields[rules.status.field],
        },
        "order mirror leaves a status it does not rank; add it to the rank table",
      );
    }
    const write = planWrite(wanted, current, rules);
    if (!write) return current?.id ?? null;
    if (this.deps.mode === "dry_run") {
      this.deps.log.info(
        {
          order: this.facts.reference,
          module,
          recordId: current?.id ?? null,
          fields: write,
          // Fields that need a record the pass would create first, so they have no value yet.
          ...(pendingFields ? { pendingFields } : {}),
        },
        current
          ? "order mirror would update, nothing written"
          : "order mirror would create, nothing written",
      );
      return current?.id ?? null;
    }
    const id = await this.deps.zoho.save(module, current?.id ?? null, write, matchOn);
    this.wrote += 1;
    return id;
  }
}
