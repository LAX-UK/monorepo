import {
  type BooksPaymentSeen,
  DEFAULT_NOTICE_READ_ALLOWANCE,
  DEFAULT_STATUS_CHECK_ALLOWANCE,
  type DocumentStatusPort,
  type DocumentStatusReaders,
  LEGAL_ENTITIES,
  type LegalEntity,
  NO_LAX_PAYMENTS,
  type StatusCheckAllowance,
  type StatusCheckedKind,
  type TargetMode,
  asBooked,
  booksPaymentTaskReference,
  decideBooksStatus,
  fairAccountTurns,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import type { UnappliedMoney } from "@auction/domain";
import type {
  BooksStatusDue,
  BooksStatusRunOutcome,
  IAccountingBooksStatusStore,
} from "@auction/persistence/interfaces";
import type { ZohoBooksNoticeModule } from "@auction/queues";
import { ACCOUNTING_ALERTS, type AccountingAlertSink } from "./accounting-alerts.js";

/** How long after a read a document is due again: a little under a day, so each night reads it. */
export const STATUS_READ_AGAIN_AFTER_MS = 20 * 60 * 60_000;

/** Books ids are unique in an organisation: a notice names one document, a few at the very most. */
const NOTICE_READS_AT_MOST = 3;

/**
 * A notice for a document read this recently is not read again now: its mark stays for the night's
 * run. Books sends several notices for one change (a payment updates the invoice too), and a
 * replayed notice must not cost a read each time.
 */
export const NOTICE_READ_AGAIN_AFTER_MS = 10 * 60_000;

type ReadersByMode = Readonly<Partial<Record<TargetMode, DocumentStatusPort>>>;

/** Which document kind each Books module a notice names is. */
const KIND_OF_MODULE: Readonly<Record<ZohoBooksNoticeModule, StatusCheckedKind>> = {
  invoice: "invoice",
  creditnote: "credit_note",
  customerpayment: "payment",
};

/**
 * Where a payment recorded in Books by hand goes: a finance task (and its alert), opened in the
 * same transaction as the read that found it. Never anything that applies money.
 */
export interface FinanceTaskOpener {
  open(tx: Database, money: UnappliedMoney): Promise<void>;
}

export interface StatusCheckLog {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

export interface AccountingStatusCheckDeps {
  readonly store: IAccountingBooksStatusStore;
  /**
   * Where the status readers of each mode the sender serves come from; the dry run's read nothing.
   * Each run, and each day of notice reads, gets readers within a fresh share of the day's calls.
   */
  readonly statusesByMode: Readonly<Partial<Record<TargetMode, DocumentStatusReaders>>>;
  /** The Books organisation of each legal entity, for the finance task's key. */
  readonly organisationIds: Readonly<Partial<Record<LegalEntity, string>>>;
  readonly tasks: FinanceTaskOpener;
  /** Raises the warning for a payment whose hold-back ran out (its task is opened anyway). */
  readonly alerts: AccountingAlertSink;
  readonly transactions: { runInTransaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> };
  readonly log: StatusCheckLog;
  readonly now: () => Date;
  /** Each nightly run's share of the day's Books calls. */
  readonly allowance?: StatusCheckAllowance;
  /** The day's share for reads Books notices ask for, apart from the night's. */
  readonly noticeAllowance?: StatusCheckAllowance;
}

type CheckOutcome =
  | { readonly kind: "recorded"; readonly changed: boolean; readonly tasks: number }
  | { readonly kind: "rehearsal" | "budget_spent" | "unavailable" | "skipped" };

export interface StatusCheckResult {
  readonly outcome: BooksStatusRunOutcome;
  readonly checked: number;
  readonly changed: number;
  readonly tasks: number;
}

/**
 * The nightly Books status check. For each issued Books document due a read it asks Books what
 * the document is now (one read, within the run's own share of the day's budget), records what
 * changed, and opens a finance task for each payment Books shows that LAX did not send. It never
 * marks an invoice, a payment or a lot paid, and holds nothing that could: Books is not trusted to
 * move money in LAX. A Books notice only moves a document to the front (`recheckFromNotice`).
 */
export class AccountingStatusCheck {
  private readonly allowance: StatusCheckAllowance;
  private readonly noticeAllowance: StatusCheckAllowance;
  /** Today's notice readers (UTC day), built on the first notice of the day. */
  private noticeReaders: { readonly day: string; readonly byMode: ReadersByMode } | null = null;

  constructor(private readonly deps: AccountingStatusCheckDeps) {
    this.allowance = deps.allowance ?? DEFAULT_STATUS_CHECK_ALLOWANCE;
    this.noticeAllowance = deps.noticeAllowance ?? DEFAULT_NOTICE_READ_ALLOWANCE;
  }

  /** Readers for each mode, all within fresh shares of `allowance`. */
  private readersWithin(allowance: StatusCheckAllowance): ReadersByMode {
    return Object.fromEntries(
      Object.entries(this.deps.statusesByMode).flatMap(([mode, readers]) =>
        readers ? [[mode, readers.withinShare(allowance)]] : [],
      ),
    );
  }

  private noticeReadersToday(): ReadersByMode {
    const day = this.deps.now().toISOString().slice(0, 10);
    if (this.noticeReaders?.day !== day) {
      this.noticeReaders = { day, byMode: this.readersWithin(this.noticeAllowance) };
    }
    return this.noticeReaders.byMode;
  }

  /**
   * One nightly run, recorded as a run so a missed night can be told.
   *
   * Each Books account gets its own page of due documents and its own `maxCalls` share, and the
   * reads are taken from the accounts in turn, so a backlog in one account neither fills the page
   * nor spends the reads of the other: an account at its cap is dropped, and the rest carry on.
   */
  async runNightly(): Promise<StatusCheckResult> {
    const startedAt = this.deps.now();
    const runId = await this.deps.store.startRun(startedAt);
    let checked = 0;
    let changed = 0;
    let tasks = 0;
    let rehearsed = 0;
    let outcome: BooksStatusRunOutcome = "completed";
    // This run's own share, per account: it ends with the run, so the next night starts afresh.
    const readers = this.readersWithin(this.allowance);
    /** Reads taken by each account this run, and the accounts that have no more to give. */
    const reads = new Map<LegalEntity, number>();
    const spent = new Set<LegalEntity>();
    try {
      const modes = Object.keys(this.deps.statusesByMode) as TargetMode[];
      const readSince = new Date(startedAt.getTime() - STATUS_READ_AGAIN_AFTER_MS);
      const queues = await Promise.all(
        LEGAL_ENTITIES.map(async (entity) => ({
          entity,
          // One read per document, never more than the account's share allows; one more is listed
          // to tell that some were left for tomorrow.
          due: await this.deps.store.listDue(modes, readSince, this.allowance.maxCalls + 1, entity),
        })),
      );
      const unreadable = queues.flatMap((queue) => queue.due.unreadable);
      if (unreadable.length > 0) {
        this.deps.log.warn({ documentIds: unreadable }, "accounting_status_unreadable");
      }
      for (const { item } of fairAccountTurns(
        queues.map((queue) => ({ entity: queue.entity, items: queue.due.documents })),
      )) {
        // Counted on the document's own account, never the queue it came from.
        const account = item.stored.legalEntity;
        if (spent.has(account)) continue;
        if ((reads.get(account) ?? 0) >= this.allowance.maxCalls) {
          spent.add(account);
          outcome = "budget_spent";
          continue;
        }
        const result = await this.check(item, readers);
        if (result.kind === "skipped") continue;
        reads.set(account, (reads.get(account) ?? 0) + 1);
        if (result.kind === "budget_spent") {
          // This account's share or its day's budget is gone; the other account still has its own.
          spent.add(account);
          outcome = "budget_spent";
          continue;
        }
        if (result.kind === "rehearsal") rehearsed += 1;
        if (result.kind === "recorded") {
          checked += 1;
          if (result.changed) changed += 1;
          tasks += result.tasks;
        }
      }
      if (outcome === "completed" && checked === 0 && rehearsed > 0) outcome = "rehearsal";
    } catch (error) {
      await this.deps.store.finishRun(
        runId,
        "failed",
        { checked, changed, tasks },
        this.deps.now(),
      );
      throw error;
    }
    await this.deps.store.finishRun(runId, outcome, { checked, changed, tasks }, this.deps.now());
    this.deps.log.info(
      {
        outcome,
        checked,
        changed,
        tasks,
        // Per account, so a run that stopped on one account's cap can be told from a quiet night.
        reads: Object.fromEntries(reads),
        ...(spent.size > 0 ? { accountsAtCap: [...spent].sort() } : {}),
      },
      "accounting_status_check_finished",
    );
    return { outcome, checked, changed, tasks };
  }

  /**
   * A signed Books notice named a document: it is only a hint. The document is marked to be read
   * first and read now, from Books; nothing the notice said is used. A notice for books or a
   * document LAX does not hold changes nothing.
   */
  async recheckFromNotice(notice: {
    readonly organizationId: string;
    readonly module: ZohoBooksNoticeModule;
    readonly entityId: string;
  }): Promise<"read" | "not_ours" | "not_read"> {
    // On the test deployment both entities hold one organisation, so a notice can name several.
    const entities = (Object.entries(this.deps.organisationIds) as [LegalEntity, string][])
      .filter(([, id]) => id === notice.organizationId)
      .map(([entity]) => entity);
    const kind = KIND_OF_MODULE[notice.module];
    if (entities.length === 0 || !kind) return "not_ours";
    const modes = Object.keys(this.deps.statusesByMode) as TargetMode[];
    const documentIds: string[] = [];
    // The cap is across the entities, not per entity: a shared organisation must not read twice.
    for (const entity of entities) {
      const remaining = NOTICE_READS_AT_MOST - documentIds.length;
      if (remaining <= 0) break;
      documentIds.push(
        ...(await this.deps.store.requestRecheck(
          modes,
          entity,
          kind,
          notice.entityId,
          this.deps.now(),
          remaining,
        )),
      );
    }
    let read = false;
    let held = false;
    const readers = this.noticeReadersToday();
    const recently = this.deps.now().getTime() - NOTICE_READ_AGAIN_AFTER_MS;
    for (const documentId of documentIds) {
      const due = await this.deps.store.findDue(documentId);
      if (!due) continue;
      held = true;
      // Read moments ago: the mark stays, and tonight's run reads it first.
      if (due.checkedAt && due.checkedAt.getTime() > recently) continue;
      // Not read now (the notices' share spent, Books unclear, a rehearsal): the mark stays, and
      // tonight's run reads it first.
      if ((await this.check(due, readers)).kind === "recorded") read = true;
    }
    if (!held) return "not_ours";
    return read ? "read" : "not_read";
  }

  private async check(item: BooksStatusDue, readers: ReadersByMode): Promise<CheckOutcome> {
    const { stored } = item;
    const port = stored.target ? readers[stored.target.mode] : undefined;
    if (!port || !stored.target || stored.record.status !== "issued") return { kind: "skipped" };
    const readFrom = this.deps.now();
    const read = await port.readStatus(asBooked(stored), stored.record.issued);
    if (read.status === "rehearsal" || read.status === "budget_spent") return { kind: read.status };
    if (read.status === "unavailable") {
      this.deps.log.warn(
        { documentId: stored.id, reason: read.reason },
        "accounting_status_unavailable",
      );
      return { kind: "unavailable" };
    }
    const seen =
      read.status === "read" ? read.reading.payments.map((p) => p.providerPaymentId) : [];
    // Only an invoice shows payments; with none to tell apart there is nothing to look up.
    const laxPayments =
      seen.length > 0
        ? await this.deps.store.laxPaymentsFor(
            { legalEntity: stored.legalEntity, target: stored.target, reference: stored.reference },
            seen,
          )
        : NO_LAX_PAYMENTS;
    const observedAt = this.deps.now();
    const decision = await this.deps.transactions.runInTransaction(async (tx) => {
      // Decided from what is recorded now, under the document's lock: another read of the same
      // document that finished meanwhile is not recorded twice.
      const previous = await this.deps.store.lockForRecord(tx, stored.id);
      const decided = decideBooksStatus({ previous, read, laxPayments, now: observedAt });
      await this.deps.store.record(tx, stored.id, decided, observedAt, readFrom);
      const released = new Set(decided.releasedFromHold.map((r) => r.payment.providerPaymentId));
      for (const payment of decided.financeTasks) {
        await this.deps.tasks.open(
          tx,
          this.taskFor(
            stored.legalEntity,
            stored.reference,
            payment,
            released.has(payment.providerPaymentId),
          ),
        );
      }
      return decided;
    });
    for (const { payment, heldSince } of decision.releasedFromHold) {
      // Once per payment: its task is open now and its id is in the snapshot, so it is not held
      // or released again.
      this.deps.alerts.raise(ACCOUNTING_ALERTS.booksPaymentHeldBackTooLong, {
        documentId: stored.id,
        legalEntity: stored.legalEntity,
        reference: stored.reference,
        booksPaymentId: payment.providerPaymentId,
        heldSince: new Date(heldSince).toISOString(),
      });
    }
    if (decision.heldBack.length > 0) {
      // A LAX payment on this invoice is not settled yet: these may be LAX's own. Read again later;
      // after a few days the hold ends and each is reported anyway (`releasedFromHold`).
      this.deps.log.warn(
        {
          documentId: stored.id,
          reference: stored.reference,
          booksPaymentIds: decision.heldBack.map((p) => p.providerPaymentId),
        },
        "accounting_status_payments_held_back",
      );
    }
    for (const change of decision.changes) {
      this.deps.log.info(
        {
          documentId: stored.id,
          reference: stored.reference,
          change: change.kind,
          ...(change.kind === "state_changed"
            ? { from: change.from, to: change.to }
            : { booksPaymentId: change.payment.providerPaymentId }),
        },
        "accounting_status_changed",
      );
    }
    return {
      kind: "recorded",
      changed: decision.changes.length > 0,
      tasks: decision.financeTasks.length,
    };
  }

  private taskFor(
    entity: LegalEntity,
    reference: string,
    payment: BooksPaymentSeen,
    possiblyLaxOwn: boolean,
  ): UnappliedMoney {
    const organisation = this.deps.organisationIds[entity] ?? entity;
    return {
      reason: "books_payment_recorded_by_hand",
      paymentId: null,
      paymentGroupId: null,
      stripePaymentIntentId: null,
      stripeChargeId: null,
      stripeCustomerId: null,
      booksPaymentKey: booksPaymentTaskReference(
        organisation,
        payment.providerPaymentId,
        reference,
      ),
      accountingReference: reference,
      booksPaymentMode: payment.mode,
      booksPaymentDate: payment.date,
      ...(possiblyLaxOwn ? { booksPossiblyLaxOwn: true } : {}),
      amountCents: payment.amountPence,
      currency: "GBP",
    };
  }
}
