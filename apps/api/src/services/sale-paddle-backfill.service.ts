import type {
  IApprovedRegistrationPaddleWriter,
  ISaleChannelReader,
  ISalePaddleBackfillReader,
  ISalePaddleStandingReader,
  PaddleBackfillSale,
  SalePaddleBuyer,
} from "@auction/persistence/interfaces";
import type { IDomainEventSink } from "./domain-event-sink.js";
import { publishPaddleAssigned } from "./paddle-events.js";
import { recordPaddleAllocation } from "./paddle-metrics.js";
import {
  type EnsureSalePaddleResult,
  type SalePaddleSkipReason,
  automaticPaddleSkipReason,
} from "./sale-paddle.service.js";

/** Why a bidder or registration was left without a paddle by this run. */
export type PaddleBackfillSkipReason =
  | SalePaddleSkipReason
  /** The registration was changed by someone else since it was listed. */
  | "changed";

/** What happened to one group of bidders in one sale. In a dry run `assigned` means "would be". */
export type PaddleBackfillGroupReport = {
  found: number;
  assigned: number;
  skipped: Partial<Record<PaddleBackfillSkipReason, number>>;
  failed: number;
};

export type PaddleBackfillSaleReport = {
  saleId: string;
  title: string;
  status: string;
  /** Set when the whole sale is left alone (closed, or run on ATG); both groups are then empty. */
  saleSkipped?: "sale_not_open" | "atg_sale";
  /** Approved registrations without a paddle, by decision time. */
  approved: PaddleBackfillGroupReport;
  /** Bidders with commitments who need no registration, by first commitment. */
  committed: PaddleBackfillGroupReport;
};

export type PaddleBackfillReport = {
  dryRun: boolean;
  sales: PaddleBackfillSaleReport[];
  totals: { approved: PaddleBackfillGroupReport; committed: PaddleBackfillGroupReport };
};

export type PaddleBackfillOptions = {
  /** Rows read per page. */
  batchSize: number;
  /** Tries for a sale whose paddle lock is held by someone else, before the row is left for the next run. */
  busyAttempts: number;
  /** Pause before the second try; each later pause is one step longer. */
  busyBackoffMs: number;
  lockTimeoutMs: number;
  statementTimeoutMs: number;
};

export const DEFAULT_PADDLE_BACKFILL_OPTIONS: PaddleBackfillOptions = {
  batchSize: 200,
  busyAttempts: 6,
  busyBackoffMs: 150,
  lockTimeoutMs: 300,
  statementTimeoutMs: 1_500,
};

type Log = {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
};

export type PaddleBackfillDeps = {
  reader: ISalePaddleBackfillReader;
  standing: ISalePaddleStandingReader;
  /** Gives a bidder who needs no registration a paddle: the same service every bid uses, with trigger `backfill`. */
  ensurer: { ensureSalePaddle(input: BackfillEnsureInput): Promise<EnsureSalePaddleResult> };
  approvedWriter: IApprovedRegistrationPaddleWriter;
  events: IDomainEventSink;
  channels: Pick<ISaleChannelReader, "getSaleOwnership">;
  log: Log;
  options?: Partial<PaddleBackfillOptions>;
  sleep?: (ms: number) => Promise<void>;
};

type BackfillEnsureInput = { userId: string; buyerLegalEntityId: string; saleId: string };

type Outcome = { kind: "assigned" } | { kind: "skipped"; reason: PaddleBackfillSkipReason };

const emptyGroup = (): PaddleBackfillGroupReport => ({
  found: 0,
  assigned: 0,
  skipped: {},
  failed: 0,
});

/** Reasons after which the row is gone from the list (someone else dealt with it). */
const LEAVES_THE_LIST: ReadonlySet<PaddleBackfillSkipReason> = new Set([
  "already_assigned",
  "registration_decided",
  "changed",
]);

/**
 * Gives the paddles that existing bidders in scheduled and active sales are missing, in an order
 * that never depends on when the job runs: approved registrations first (by decision time), then
 * bidders with commitments who need no registration (by first commitment). Closed sales and sales
 * run on ATG are left alone.
 *
 * Every paddle is its own short transaction through the shared allocator, and no paddle ever waits
 * for the sale's lock, so the job is safe to run while a sale is live: a sale that is busy is
 * retried politely and then left for the next run. Running it again assigns nothing that is
 * already assigned. A dry run reads the same lists and applies the same rules but writes nothing.
 */
export class SalePaddleBackfillService {
  private readonly options: PaddleBackfillOptions;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly deps: PaddleBackfillDeps) {
    this.options = { ...DEFAULT_PADDLE_BACKFILL_OPTIONS, ...deps.options };
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async run(input: { apply: boolean; saleId?: string }): Promise<PaddleBackfillReport> {
    const sales = await this.deps.reader.listSales(input.saleId);
    const report: PaddleBackfillReport = {
      dryRun: !input.apply,
      sales: [],
      totals: { approved: emptyGroup(), committed: emptyGroup() },
    };
    for (const sale of sales) {
      const saleReport = await this.runSale(sale, input.apply);
      report.sales.push(saleReport);
      addGroup(report.totals.approved, saleReport.approved);
      addGroup(report.totals.committed, saleReport.committed);
    }
    this.deps.log.info(
      {
        event: "sale_paddle.backfill",
        dryRun: report.dryRun,
        sales: report.sales.length,
        approved: report.totals.approved,
        committed: report.totals.committed,
      },
      report.dryRun ? "sale paddle backfill (dry run)" : "sale paddle backfill",
    );
    return report;
  }

  private async runSale(
    sale: PaddleBackfillSale,
    apply: boolean,
  ): Promise<PaddleBackfillSaleReport> {
    const base = { ...sale, approved: emptyGroup(), committed: emptyGroup() };
    if (sale.status !== "scheduled" && sale.status !== "active") {
      return { ...base, saleSkipped: "sale_not_open" };
    }
    const ownership = await this.deps.channels.getSaleOwnership(sale.saleId);
    if (ownership?.sellingPlatform === "atg") return { ...base, saleSkipped: "atg_sale" };

    await this.walk(
      apply,
      base.approved,
      (page) => this.deps.reader.approvedWithoutPaddle(sale.saleId, page),
      (row) => (apply ? this.assignApproved(row.registrationId) : Promise.resolve(assigned())),
    );
    await this.walk(
      apply,
      base.committed,
      (page) => this.deps.reader.committedBiddersWithoutPaddle(sale.saleId, page),
      (row) =>
        apply ? this.ensureAutomatic(sale.saleId, row) : this.dryRunAutomatic(sale.saleId, row),
    );
    return base;
  }

  /**
   * Pages through a list. A row that is still listed after its turn (left for a later run) moves
   * the next page along; a row that was assigned, or that someone else dealt with, has left the
   * list. In a dry run nothing leaves, so every row moves the page along.
   */
  private async walk<Row>(
    apply: boolean,
    group: PaddleBackfillGroupReport,
    read: (page: { offset: number; limit: number }) => Promise<Row[]>,
    handle: (row: Row) => Promise<Outcome>,
  ): Promise<void> {
    const limit = this.options.batchSize;
    let offset = 0;
    for (;;) {
      const rows = await read({ offset, limit });
      for (const row of rows) {
        group.found += 1;
        const outcome = await this.settle(apply, group, row, handle);
        if (outcome === "stays") offset += 1;
      }
      if (rows.length < limit) return;
    }
  }

  private async settle<Row>(
    apply: boolean,
    group: PaddleBackfillGroupReport,
    row: Row,
    handle: (row: Row) => Promise<Outcome>,
  ): Promise<"stays" | "leaves"> {
    try {
      const outcome = await handle(row);
      if (outcome.kind === "assigned") {
        group.assigned += 1;
        return apply ? "leaves" : "stays";
      }
      group.skipped[outcome.reason] = (group.skipped[outcome.reason] ?? 0) + 1;
      return LEAVES_THE_LIST.has(outcome.reason) ? "leaves" : "stays";
    } catch (error) {
      group.failed += 1;
      this.deps.log.warn(
        { event: "sale_paddle.backfill_failed", error: String(error) },
        "sale paddle backfill: one bidder failed",
      );
      return "stays";
    }
  }

  /** An approved registration with no paddle: give it the next number, or leave it for a later run. */
  private async assignApproved(registrationId: string): Promise<Outcome> {
    return this.retryWhileBusy(async () => {
      const started = Date.now();
      const written = await this.deps.approvedWriter.assign(
        registrationId,
        {
          lockTimeoutMs: this.options.lockTimeoutMs,
          statementTimeoutMs: this.options.statementTimeoutMs,
        },
        (tx, record) =>
          publishPaddleAssigned(this.deps.events.withTx(tx), {
            saleId: record.saleId,
            registrationId: record.registrationId,
            userId: record.userId,
            buyerLegalEntityId: record.buyerLegalEntityId,
            paddleNumber: record.paddleNumber,
            previousPaddleNumber: null,
            trigger: "backfill",
            actorUserId: null,
          }),
      );
      if (written.outcome === "skipped") return skipped(written.reason);
      recordPaddleAllocation("backfill", "assigned", Date.now() - started);
      return assigned();
    });
  }

  /** A bidder with commitments and no registration: the same service and rule a first bid uses. */
  private async ensureAutomatic(saleId: string, row: SalePaddleBuyer): Promise<Outcome> {
    return this.retryWhileBusy(async () => {
      const result = await this.deps.ensurer.ensureSalePaddle({
        userId: row.userId,
        buyerLegalEntityId: row.buyerLegalEntityId,
        saleId,
      });
      return result.status === "assigned" ? assigned() : skipped(result.reason);
    });
  }

  /** The same decision a first bid makes, read without writing anything. */
  private async dryRunAutomatic(saleId: string, row: SalePaddleBuyer): Promise<Outcome> {
    const standing = await this.deps.standing.find(
      { saleId },
      { userId: row.userId, buyerLegalEntityId: row.buyerLegalEntityId },
    );
    if (!standing) return skipped("sale_not_found");
    const reason = automaticPaddleSkipReason(standing);
    return reason ? skipped(reason) : assigned();
  }

  private async retryWhileBusy(attempt: () => Promise<Outcome>): Promise<Outcome> {
    let outcome = await attempt();
    for (let tries = 1; tries < this.options.busyAttempts && isBusy(outcome); tries += 1) {
      await this.sleep(this.options.busyBackoffMs * tries);
      outcome = await attempt();
    }
    return outcome;
  }
}

const assigned = (): Outcome => ({ kind: "assigned" });
const skipped = (reason: PaddleBackfillSkipReason): Outcome => ({ kind: "skipped", reason });
const isBusy = (outcome: Outcome): boolean =>
  outcome.kind === "skipped" && outcome.reason === "sale_busy";

function addGroup(into: PaddleBackfillGroupReport, from: PaddleBackfillGroupReport): void {
  into.found += from.found;
  into.assigned += from.assigned;
  into.failed += from.failed;
  for (const [reason, count] of Object.entries(from.skipped)) {
    const key = reason as PaddleBackfillSkipReason;
    into.skipped[key] = (into.skipped[key] ?? 0) + (count ?? 0);
  }
}
