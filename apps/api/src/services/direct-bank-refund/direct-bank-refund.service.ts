import {
  DIRECT_BANK_REFUND_REASON_MAX,
  DIRECT_BANK_REFUND_REASON_MIN,
  type DirectBankRefund,
  type DirectBankRefundCode,
  type DirectBankRefundRefusalCode,
  type Pence,
  approveDirectBankRefund,
  directBankRefundMessage,
  lockRefundDestination,
  paymentRefundablePence,
  recordDirectBankRefundInBooks,
  refundCapPence,
  requestDirectBankRefund,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import type {
  BankSourceRow,
  BankSourceSealed,
  DirectBankRefundAuditRow,
  DirectBankRefundRow,
  DirectBankRefundStatus,
  IDirectBankRefundRepository,
  ITransactionRunner,
  IUserRepository,
  PaymentRefundFacts,
} from "@auction/persistence/interfaces";
import {
  DIRECT_BANK_REFUND_ACCESS,
  type StaffRoles,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import type {
  BankSourceRecordedDto,
  CorrectBankSourceBody,
  DirectBankRefundAuditEntryDto,
  DirectBankRefundDetailDto,
  DirectBankRefundDto,
  DirectBankRefundStatusDto,
  EligibleBankRefundDto,
  RecordBankSourceBody,
  RecordDirectBankRefundBody,
  RequestDirectBankRefundBody,
  WithdrawDirectBankRefundBody,
} from "@auction/validators";
import { type BankSourceSealer, BankSourceSealingError } from "./bank-source-sealer.js";

export type DirectBankRefundActor = {
  readonly userId: string;
  readonly role: UserRole;
  readonly staffRoles: StaffRoles | undefined;
};

/** The refusals' HTTP status: not found, bad input, and everything else a conflict with the record. */
function statusOf(code: DirectBankRefundRefusalCode): 400 | 403 | 404 | 409 | 503 {
  switch (code) {
    case "refund_not_found":
    case "credit_note_missing":
    case "payment_missing":
      return 404;
    case "approver_is_requester":
    case "approver_recorded_source":
      return 403;
    case "source_sealing_unavailable":
      return 503;
    case "bad_withdrawal":
    case "bad_amount":
    case "bad_reason":
    case "bad_actor":
    case "bad_account":
    case "bad_date":
      return 400;
    default:
      return 409;
  }
}

/** A refusal a person can act on: a stable code and the one sentence for it. */
export class DirectBankRefundError extends Error {
  readonly status: 400 | 403 | 404 | 409 | 503;
  constructor(
    readonly code: DirectBankRefundRefusalCode,
    /** Facts for the audit trail: masked, never an account number. */
    readonly facts: Readonly<Record<string, unknown>> = {},
  ) {
    super(directBankRefundMessage(code));
    this.name = "DirectBankRefundError";
    this.status = statusOf(code);
  }
}

export interface DirectBankRefundLog {
  info(details: Record<string, unknown>, message: string): void;
}

export type DirectBankRefundDeps = {
  readonly refunds: IDirectBankRefundRepository;
  /** Seals and opens sending account numbers; null when `BANK_SOURCE_DEK_KEY` is not set. */
  readonly sealer: BankSourceSealer | null;
  readonly transactions: ITransactionRunner;
  readonly users: Pick<IUserRepository, "findById">;
  readonly log?: DirectBankRefundLog;
  readonly now?: () => Date;
};

const NIL_UUID = "00000000-0000-0000-0000-000000000000";
/** Refunds count against a payment once asked for; approval counts only the ones already approved. */
const LIVE: readonly DirectBankRefundStatus[] = ["requested", "approved", "recorded"];
const COMMITTED: readonly DirectBankRefundStatus[] = ["approved", "recorded"];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const asDatabase = (tx: unknown) => tx as Database;
const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/**
 * Bank refunds for money paid outside Stripe, straight back to the account it came from.
 *
 * - The destination is never an input. It is the sending account on record for the payment
 *   (`payment_bank_source`), run through the domain's `lockRefundDestination` by
 *   `requestDirectBankRefund`; the table also locks it with a composite key. The account number is
 *   validated by the domain, then sealed (AES-256-GCM envelope) before it is stored, and opened
 *   here only to run that lock and to compare "same account". Responses and logs carry the sort
 *   code and the last four digits only.
 * - The payment is checked, not just the credit note: only a bank-transfer payment with money
 *   received and no Stripe refund can be refunded this way, and never for more than the received
 *   money less the payment's other refunds and what a re-invoice took.
 * - Each step (request, approve, withdraw, record, and recording or correcting a source) is one
 *   database transaction that locks the payment first (lot, invoice, payments sorted: the global
 *   order), then the credit note's document row, then the refund row. No Stripe or other network
 *   call is made in or out of these transactions.
 * - Every rule is the domain's (`buyer-default-rules.ts`): the requester cannot approve, nor can
 *   the person who recorded the sending account (also a database trigger), and the cap is taken
 *   under the lock.
 * - A refusal rolls its transaction back and is written to the audit trail in a statement of its
 *   own, so the trail keeps what was tried.
 */
export class DirectBankRefundService {
  private readonly now: () => Date;

  constructor(private readonly deps: DirectBankRefundDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  // ------------------------------------------------------------------------------------------
  // Reads
  // ------------------------------------------------------------------------------------------

  async list(
    viewer: DirectBankRefundActor,
    filter: { status?: DirectBankRefundStatusDto | undefined } = {},
  ): Promise<DirectBankRefundDto[]> {
    const rows = await this.deps.refunds.list(filter.status ? { status: filter.status } : {});
    const lookups = this.lookups();
    return Promise.all(rows.map((row) => this.toDto(row, viewer, lookups)));
  }

  async get(viewer: DirectBankRefundActor, refundId: string): Promise<DirectBankRefundDetailDto> {
    const row = await this.deps.refunds.findById(refundId);
    if (!row) throw new DirectBankRefundError("refund_not_found");
    const lookups = this.lookups();
    const audit = await this.deps.refunds.listAudit(row.id);
    return {
      ...(await this.toDto(row, viewer, lookups)),
      audit: await Promise.all(audit.map((entry) => this.auditDto(entry, lookups.names))),
    };
  }

  /** What the request form shows first: the locked destination and the credit notes it may use. */
  async eligible(paymentId: string): Promise<EligibleBankRefundDto> {
    const { refunds } = this.deps;
    const facts = await refunds.findCreditNotesForPayment(paymentId);
    if (!facts.paymentFound || !facts.payment) {
      return {
        paymentId,
        destination: null,
        sourceRecordedBy: null,
        paymentRefundablePence: 0,
        creditNotes: [],
        refusal: msg("payment_missing"),
      };
    }
    const source = await refunds.findBankSource(paymentId);
    const destination = source
      ? { sortCode: source.sortCode, accountLast4: source.accountLast4 }
      : null;
    const sourceRecordedBy = source ? await this.lookups().names.person(source.recordedBy) : null;
    const otherRefunds = await refunds.otherRefundsOnPaymentPence(paymentId, NIL_UUID, LIVE);
    const basis = basisOf(facts.payment, otherRefunds);
    const paymentRefusal = refusalForPayment(facts.payment, basis);
    const creditNotes = await Promise.all(
      facts.notes.map(async (note) => {
        const existing = await refunds.findByCreditNote(note.documentId);
        const taken = existing ? existing.amountPence : 0;
        const refusal: DirectBankRefundRefusalCode | null = !note.cancelsInvoice
          ? "credit_note_not_cancelling"
          : note.state !== "issued"
            ? "credit_note_not_issued"
            : existing
              ? "refund_exists_for_credit_note"
              : paymentRefusal
                ? paymentRefusal
                : !source
                  ? "source_account_missing"
                  : null;
        return {
          documentId: note.documentId,
          reference: note.reference,
          grossPence: note.grossPence,
          refundablePence: refundCapPence(Math.max(0, note.grossPence - taken), basis),
          state: note.state,
          requestable: refusal === null,
          refusal: refusal ? msg(refusal) : null,
        };
      }),
    );
    return {
      paymentId,
      destination,
      sourceRecordedBy,
      paymentRefundablePence: paymentRefundablePence(basis),
      creditNotes,
      refusal: paymentRefusal ? msg(paymentRefusal) : source ? null : msg("source_account_missing"),
    };
  }

  // ------------------------------------------------------------------------------------------
  // The known sending account
  // ------------------------------------------------------------------------------------------

  /**
   * Records where a bank payment's money came from. This is the only place an account number is
   * typed, and it is the source, never a refund's destination. The digits are validated by the
   * domain, sealed, and written with who recorded them; the record is audited. The same account
   * again is unchanged; a different one is refused (use `correctBankSource`). Nothing returns or
   * logs the number.
   */
  async recordBankSource(
    actor: DirectBankRefundActor,
    paymentId: string,
    body: RecordBankSourceBody,
  ): Promise<BankSourceRecordedDto> {
    this.assertAccess(actor);
    const account = this.validAccount(body);
    return this.refusalsAudited(
      { actor, idempotencyKey: null, refundId: null, paymentId, facts: { paymentId } },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.recordBankSourceIn(asDatabase(tx), actor, paymentId, account),
        ),
    );
  }

  private async recordBankSourceIn(
    tx: Database,
    actor: DirectBankRefundActor,
    paymentId: string,
    account: Account,
  ): Promise<BankSourceRecordedDto> {
    const { refunds } = this.deps;
    await this.lockBankPayment(tx, paymentId);
    const current = await refunds.findBankSourceSealed(paymentId, tx);
    if (current) {
      if (this.isSameAccount(current, account)) {
        return { paymentId, destination: mask(current), result: "unchanged" };
      }
      throw new DirectBankRefundError("different_account_on_record", {
        paymentId,
        onRecord: mask(current),
      });
    }
    const at = this.now();
    const recorded = await refunds.insertBankSource(
      this.newSource(paymentId, account, actor, at),
      tx,
    );
    if (!recorded) {
      throw new DirectBankRefundError("different_account_on_record", { paymentId });
    }
    await refunds.appendAudit(
      {
        refundId: null,
        paymentId,
        idempotencyKey: null,
        action: "source_recorded",
        actorId: actor.userId,
        detail: { destination: mask(recorded) },
        occurredAt: at,
      },
      tx,
    );
    this.deps.log?.info(
      { paymentId, destination: mask(recorded), result: "recorded" },
      "bank_refund_source_recorded",
    );
    return { paymentId, destination: mask(recorded), result: "recorded" };
  }

  /**
   * The reviewed correction of a sending account already on record: a superseding record, never an
   * edit, with a reason, in the audit trail, behind the same step-up as recording one. Refused while
   * any refund request for the payment is live (requested, approved or recorded): withdraw it first,
   * so an account is never changed under a request someone is about to approve.
   */
  async correctBankSource(
    actor: DirectBankRefundActor,
    paymentId: string,
    body: CorrectBankSourceBody,
  ): Promise<BankSourceRecordedDto> {
    this.assertAccess(actor);
    const account = this.validAccount(body);
    const reason = body.reason.trim();
    if (
      reason.length < DIRECT_BANK_REFUND_REASON_MIN ||
      reason.length > DIRECT_BANK_REFUND_REASON_MAX
    ) {
      throw new DirectBankRefundError("bad_reason");
    }
    return this.refusalsAudited(
      { actor, idempotencyKey: null, refundId: null, paymentId, facts: { paymentId } },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.correctBankSourceIn(asDatabase(tx), actor, paymentId, account, reason),
        ),
    );
  }

  private async correctBankSourceIn(
    tx: Database,
    actor: DirectBankRefundActor,
    paymentId: string,
    account: Account,
    reason: string,
  ): Promise<BankSourceRecordedDto> {
    const { refunds } = this.deps;
    await this.lockBankPayment(tx, paymentId);
    const current = await refunds.findBankSourceSealed(paymentId, tx);
    if (!current) throw new DirectBankRefundError("source_account_missing");
    if (await refunds.hasLiveRefundForPayment(paymentId, tx)) {
      throw new DirectBankRefundError("source_has_active_refund", { paymentId });
    }
    if (this.isSameAccount(current, account)) throw new DirectBankRefundError("source_unchanged");
    const at = this.now();
    const replaced = await refunds.insertBankSource(
      { ...this.newSource(paymentId, account, actor, at), supersedes: current.id },
      tx,
    );
    if (!replaced) throw new DirectBankRefundError("different_account_on_record", { paymentId });
    await refunds.appendAudit(
      {
        refundId: null,
        paymentId,
        idempotencyKey: null,
        action: "source_superseded",
        actorId: actor.userId,
        detail: {
          from: mask(current),
          to: mask(replaced),
          previouslyRecordedBy: current.recordedBy,
          reason,
        },
        occurredAt: at,
      },
      tx,
    );
    this.deps.log?.info(
      { paymentId, destination: mask(replaced), result: "superseded" },
      "bank_refund_source_superseded",
    );
    return { paymentId, destination: mask(replaced), result: "superseded" };
  }

  /** Locks the payment (global order) and refuses one that is missing or not a bank transfer. */
  private async lockBankPayment(tx: Database, paymentId: string): Promise<PaymentRefundFacts> {
    const { refunds } = this.deps;
    if (!(await refunds.lockPayment(paymentId, tx))) {
      throw new DirectBankRefundError("payment_missing");
    }
    const { payment } = await refunds.findCreditNotesForPayment(paymentId, tx);
    if (!payment) throw new DirectBankRefundError("payment_missing");
    if (!payment.bankTransfer) throw new DirectBankRefundError("payment_not_bank_transfer");
    return payment;
  }

  /** The domain checks the digits before anything is sealed; only a valid account gets this far. */
  private validAccount(body: { sortCode: string; accountNumber: string }): Account {
    const locked = lockRefundDestination({
      rail: "direct_bank",
      sender: { sortCode: body.sortCode, accountNumber: body.accountNumber },
    });
    if (!locked.ok) throw new DirectBankRefundError("bad_account");
    if (locked.value.via !== "direct_bank") throw new DirectBankRefundError("not_direct_bank");
    return locked.value.account;
  }

  private newSource(paymentId: string, account: Account, actor: DirectBankRefundActor, at: Date) {
    return {
      paymentId,
      sortCode: account.sortCode,
      accountNumberSealed: this.sealer().seal(account.accountNumber),
      accountLast4: account.accountNumber.slice(-4),
      recordedBy: actor.userId,
      at,
    };
  }

  /** The "same account" comparison runs on the opened number here, never in SQL. */
  private isSameAccount(held: BankSourceSealed, account: Account): boolean {
    return held.sortCode === account.sortCode && this.openNumber(held) === account.accountNumber;
  }

  private sealer(): BankSourceSealer {
    if (!this.deps.sealer) throw new DirectBankRefundError("source_sealing_unavailable");
    return this.deps.sealer;
  }

  private openNumber(source: BankSourceSealed): string {
    try {
      return this.sealer().open(source.accountNumberSealed);
    } catch (error) {
      if (error instanceof BankSourceSealingError) {
        throw new DirectBankRefundError("source_sealing_unavailable");
      }
      throw error;
    }
  }

  // ------------------------------------------------------------------------------------------
  // Request, approve, withdraw, record
  // ------------------------------------------------------------------------------------------

  async request(
    actor: DirectBankRefundActor,
    body: RequestDirectBankRefundBody,
    idempotencyKey: string,
  ): Promise<DirectBankRefundDto> {
    this.assertAccess(actor);
    const row = await this.refusalsAudited(
      {
        actor,
        idempotencyKey,
        refundId: null,
        paymentId: null,
        facts: { paymentId: body.paymentId },
      },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.requestIn(asDatabase(tx), actor, body, idempotencyKey),
        ),
    );
    return this.toDto(row, actor, this.lookups());
  }

  private async requestIn(
    tx: Database,
    actor: DirectBankRefundActor,
    body: RequestDirectBankRefundBody,
    idempotencyKey: string,
  ): Promise<DirectBankRefundRow> {
    const { refunds } = this.deps;
    // The payment first (lot, invoice, payments sorted), so what it shows is read under its lock.
    if (!(await refunds.lockPayment(body.paymentId, tx))) {
      throw new DirectBankRefundError("payment_missing");
    }
    const facts = await refunds.findCreditNotesForPayment(body.paymentId, tx);
    if (!facts.paymentFound || !facts.payment) throw new DirectBankRefundError("payment_missing");
    const listed = facts.notes.find((n) => same(n.documentId, body.creditNoteDocumentId));
    if (!listed) {
      const other = await refunds.findCreditNote(body.creditNoteDocumentId, tx);
      throw new DirectBankRefundError(
        other ? "payment_not_for_credit_note" : "credit_note_missing",
      );
    }
    // Then the credit note's row; the refund row follows.
    await refunds.lockCreditNote(listed.documentId, tx);
    const note = await refunds.findCreditNote(listed.documentId, tx);
    if (!note) throw new DirectBankRefundError("credit_note_missing");
    if (!listed.cancelsInvoice) throw new DirectBankRefundError("credit_note_not_cancelling");
    if (note.state !== "issued") throw new DirectBankRefundError("credit_note_not_issued");

    const existing = await refunds.findByCreditNote(note.documentId, tx);
    if (existing) {
      if (existing.idempotencyKey === idempotencyKey && same(existing.requestedBy, actor.userId)) {
        return existing; // a repeat of the same request
      }
      throw new DirectBankRefundError("refund_exists_for_credit_note");
    }
    const otherRefunds = await refunds.otherRefundsOnPaymentPence(
      body.paymentId,
      NIL_UUID,
      LIVE,
      tx,
    );
    const basis = basisOf(facts.payment, otherRefunds);
    const paymentRefusal = refusalForPayment(facts.payment, basis);
    if (paymentRefusal) throw new DirectBankRefundError(paymentRefusal);

    const sealed = await refunds.findBankSourceSealed(body.paymentId, tx);
    if (!sealed) throw new DirectBankRefundError("source_account_missing");
    const accountNumber = this.openNumber(sealed);

    const others = await refunds.othersApprovedOrRecordedPence(note.documentId, NIL_UUID, tx);
    const at = this.now();
    const planned = requestDirectBankRefund({
      idempotencyKey,
      creditNoteReference: note.reference,
      // The smaller of what the credit note and the payment's received money have left.
      refundablePence: refundCapPence(note.grossPence - others, basis),
      amountPence: body.amountPence as Pence,
      // The account is the one on record; the request has no account of its own to offer.
      source: {
        rail: "direct_bank",
        sender: { sortCode: sealed.sortCode, accountNumber },
      },
      reason: body.reason,
      requestedBy: actor.userId,
      at: at.toISOString(),
    });
    if (!planned.ok) throw new DirectBankRefundError(planned.refusal.code);

    const inserted = await refunds.insertRequested(
      {
        idempotencyKey,
        paymentId: body.paymentId,
        bankSourceId: sealed.id,
        sortCode: sealed.sortCode,
        accountLast4: sealed.accountLast4,
        creditNoteDocumentId: note.documentId,
        creditNoteReference: note.reference,
        amountPence: planned.value.amountPence,
        reason: planned.value.reason,
        requestedBy: actor.userId,
        requestedAt: at,
      },
      tx,
    );
    if (!same(inserted.refund.requestedBy, actor.userId)) {
      throw new DirectBankRefundError("idempotency_key_in_use");
    }
    // A repeat of a key whose request was withdrawn is not a live request: ask afresh.
    if (inserted.refund.status === "withdrawn") {
      throw new DirectBankRefundError("idempotency_key_in_use");
    }
    if (inserted.created) {
      await refunds.appendAudit(
        {
          refundId: inserted.refund.id,
          idempotencyKey,
          action: "requested",
          actorId: actor.userId,
          detail: { amountPence: inserted.refund.amountPence, destination: mask(sealed) },
          occurredAt: at,
        },
        tx,
      );
      this.deps.log?.info(
        { refundId: inserted.refund.id, destination: mask(sealed) },
        "bank_refund_requested",
      );
    }
    return inserted.refund;
  }

  async approve(actor: DirectBankRefundActor, refundId: string): Promise<DirectBankRefundDto> {
    this.assertAccess(actor);
    const row = await this.refusalsAudited(
      { actor, idempotencyKey: null, refundId, paymentId: null, facts: {} },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.approveIn(asDatabase(tx), actor, refundId),
        ),
    );
    return this.toDto(row, actor, this.lookups());
  }

  private async approveIn(
    tx: Database,
    actor: DirectBankRefundActor,
    refundId: string,
  ): Promise<DirectBankRefundRow> {
    const { refunds } = this.deps;
    const { row, domain, grossPence, othersPence, payment, source } = await this.lockedForStep(
      tx,
      refundId,
    );
    if (row.status === "withdrawn") throw new DirectBankRefundError("already_withdrawn");
    const at = this.now();
    let refundable = grossPence - othersPence;
    if (row.status === "requested") {
      // Re-checked under the payment's lock: Stripe may have refunded it, or other refunds taken the money.
      const otherRefunds = await refunds.otherRefundsOnPaymentPence(
        row.paymentId,
        row.id,
        COMMITTED,
        tx,
      );
      const basis = basisOf(payment, otherRefunds);
      const paymentRefusal = refusalForPayment(payment, basis);
      if (paymentRefusal) throw new DirectBankRefundError(paymentRefusal);
      refundable = refundCapPence(refundable, basis);
    }
    const result = approveDirectBankRefund(domain, {
      approverId: actor.userId,
      at: at.toISOString(),
      refundablePence: refundable as Pence,
    });
    if (!result.ok)
      throw new DirectBankRefundError(result.refusal.code, { amountPence: row.amountPence });
    // Whoever named the account can never be the one who approves a refund to it.
    if (same(source.recordedBy, actor.userId)) {
      throw new DirectBankRefundError("approver_recorded_source", { amountPence: row.amountPence });
    }
    // The same approver again (a retried click) leaves the record as it is.
    if (row.status !== "requested") return row;
    const approved = await refunds.markApproved(row.id, { approverId: actor.userId, at }, tx);
    await refunds.appendAudit(
      {
        refundId: row.id,
        idempotencyKey: row.idempotencyKey,
        action: "approved",
        actorId: actor.userId,
        detail: { amountPence: row.amountPence },
        occurredAt: at,
      },
      tx,
    );
    this.deps.log?.info({ refundId: row.id }, "bank_refund_approved");
    return approved;
  }

  /**
   * Takes a mistaken request back, so its credit note is free to be asked for again. The person who
   * asked, or finance, may do it, only while it is still requested: an approved refund may already
   * have been paid, so it can no longer be withdrawn. The reason is kept in the audit trail. Withdrawing again leaves it as it is.
   */
  async withdraw(
    actor: DirectBankRefundActor,
    refundId: string,
    body: WithdrawDirectBankRefundBody,
  ): Promise<DirectBankRefundDto> {
    this.assertAccess(actor);
    const reason = body.reason.trim();
    if (
      reason.length < DIRECT_BANK_REFUND_REASON_MIN ||
      reason.length > DIRECT_BANK_REFUND_REASON_MAX
    ) {
      throw new DirectBankRefundError("bad_withdrawal");
    }
    const row = await this.refusalsAudited(
      { actor, idempotencyKey: null, refundId, paymentId: null, facts: {} },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.withdrawIn(asDatabase(tx), actor, refundId, reason),
        ),
    );
    return this.toDto(row, actor, this.lookups());
  }

  private async withdrawIn(
    tx: Database,
    actor: DirectBankRefundActor,
    refundId: string,
    reason: string,
  ): Promise<DirectBankRefundRow> {
    const { refunds } = this.deps;
    const row = await this.lockRefund(tx, refundId);
    if (row.status === "withdrawn") return row;
    if (row.status === "recorded") throw new DirectBankRefundError("already_recorded");
    // Once approved the money may already have left the bank: withdrawing then could let the
    // credit note be refunded a second time. Only a request nobody has approved is taken back.
    if (row.status === "approved") throw new DirectBankRefundError("approved_cannot_withdraw");
    // The requester or a finance approver; access to this action is finance, so both qualify.
    if (!same(row.requestedBy, actor.userId) && !hasAccess(actor)) {
      throw new DirectBankRefundError("bad_actor");
    }
    const at = this.now();
    const withdrawn = await refunds.markWithdrawn(row.id, { actorId: actor.userId, at }, tx);
    await refunds.appendAudit(
      {
        refundId: row.id,
        idempotencyKey: row.idempotencyKey,
        action: "withdrawn",
        actorId: actor.userId,
        detail: { amountPence: row.amountPence, wasStatus: row.status, reason },
        occurredAt: at,
      },
      tx,
    );
    this.deps.log?.info({ refundId: row.id }, "bank_refund_withdrawn");
    return withdrawn;
  }

  /**
   * Once the money has left the bank: records the day it was paid. The worker then records the
   * refund in the books against the credit note, once. Recording again leaves it as it is.
   */
  async record(
    actor: DirectBankRefundActor,
    refundId: string,
    body: RecordDirectBankRefundBody,
  ): Promise<DirectBankRefundDto> {
    this.assertAccess(actor);
    const row = await this.refusalsAudited(
      { actor, idempotencyKey: null, refundId, paymentId: null, facts: {} },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.recordIn(asDatabase(tx), actor, refundId, body),
        ),
    );
    return this.toDto(row, actor, this.lookups());
  }

  private async recordIn(
    tx: Database,
    actor: DirectBankRefundActor,
    refundId: string,
    body: RecordDirectBankRefundBody,
  ): Promise<DirectBankRefundRow> {
    const { refunds } = this.deps;
    const { row, domain, creditNoteState } = await this.lockedForStep(tx, refundId);
    if (row.status === "recorded") return row;
    if (row.status === "withdrawn") throw new DirectBankRefundError("already_withdrawn");
    const at = this.now();
    if (row.status === "approved" && creditNoteState !== "issued") {
      throw new DirectBankRefundError("credit_note_not_issued");
    }
    if (body.paidOn > dayOf(at)) throw new DirectBankRefundError("bad_date");
    const result = recordDirectBankRefundInBooks(domain, {
      actorId: actor.userId,
      paidOn: body.paidOn,
      at: at.toISOString(),
    });
    if (!result.ok)
      throw new DirectBankRefundError(
        result.refusal.code === "not_approved" ? "refund_not_approved" : result.refusal.code,
      );
    const recorded = await refunds.markRecorded(
      row.id,
      { actorId: actor.userId, paidOn: body.paidOn, at },
      tx,
    );
    await refunds.appendAudit(
      {
        refundId: row.id,
        idempotencyKey: row.idempotencyKey,
        action: "recorded_in_books",
        actorId: actor.userId,
        detail: { paidOn: body.paidOn, amountPence: row.amountPence },
        occurredAt: at,
      },
      tx,
    );
    this.deps.log?.info({ refundId: row.id }, "bank_refund_recorded");
    return recorded;
  }

  /** Payment, credit note, then refund row, in that order; returns the refund as stored. */
  private async lockRefund(tx: Database, refundId: string): Promise<DirectBankRefundRow> {
    const { refunds } = this.deps;
    const unlocked = await refunds.findById(refundId, tx);
    if (!unlocked) throw new DirectBankRefundError("refund_not_found");
    await refunds.lockPayment(unlocked.paymentId, tx);
    await refunds.lockCreditNote(unlocked.creditNoteDocumentId, tx);
    const row = await refunds.findByIdForUpdate(refundId, tx);
    if (!row) throw new DirectBankRefundError("refund_not_found");
    return row;
  }

  /** The locks, the domain's view of the refund, and the cap's inputs. */
  private async lockedForStep(tx: Database, refundId: string) {
    const { refunds } = this.deps;
    const row = await this.lockRefund(tx, refundId);
    const note = await refunds.findCreditNote(row.creditNoteDocumentId, tx);
    if (!note) throw new DirectBankRefundError("credit_note_missing");
    // The account this refund was locked to when it was asked for, not whatever is current now.
    const sealed = await refunds.findBankSourceSealedById(row.bankSourceId, tx);
    if (!sealed) throw new DirectBankRefundError("source_account_missing");
    const { payment } = await refunds.findCreditNotesForPayment(row.paymentId, tx);
    if (!payment) throw new DirectBankRefundError("payment_missing");
    const othersPence = await refunds.othersApprovedOrRecordedPence(
      row.creditNoteDocumentId,
      row.id,
      tx,
    );
    return {
      row,
      domain: toDomain(row, {
        sortCode: sealed.sortCode,
        accountNumber: this.openNumber(sealed),
      }),
      grossPence: note.grossPence,
      creditNoteState: note.state,
      othersPence,
      payment,
      source: sealed as BankSourceRow,
    };
  }

  // ------------------------------------------------------------------------------------------
  // Refusals and the audit trail
  // ------------------------------------------------------------------------------------------

  /**
   * Runs one step; when it is refused, its transaction has rolled back, so the refusal is written
   * to the audit trail on its own before the error goes on. A refusal that names no refund or
   * payment that exists (nothing was found) leaves no row to attach to and is not written.
   */
  private async refusalsAudited<T>(
    context: {
      actor: DirectBankRefundActor;
      idempotencyKey: string | null;
      refundId: string | null;
      paymentId: string | null;
      facts: Record<string, unknown>;
    },
    step: () => Promise<T>,
  ): Promise<T> {
    try {
      return await step();
    } catch (error) {
      if (
        error instanceof DirectBankRefundError &&
        error.code !== "refund_not_found" &&
        !(error.code === "payment_missing" && context.paymentId !== null)
      ) {
        await this.deps.refunds.appendAudit({
          refundId: context.refundId,
          paymentId: context.paymentId,
          idempotencyKey: context.idempotencyKey,
          action: "refused",
          actorId: context.actor.userId,
          detail: { code: error.code, ...context.facts, ...error.facts },
          occurredAt: this.now(),
        });
      }
      throw error;
    }
  }

  private assertAccess(actor: DirectBankRefundActor): void {
    if (!hasAccess(actor)) throw new DirectBankRefundError("bad_actor");
  }

  // ------------------------------------------------------------------------------------------
  // Shapes
  // ------------------------------------------------------------------------------------------

  private lookups(): Lookups {
    return { names: new NameCache(this.deps.users), sources: new SourceCache(this.deps.refunds) };
  }

  private async toDto(
    row: DirectBankRefundRow,
    viewer: DirectBankRefundActor,
    lookups: Lookups,
  ): Promise<DirectBankRefundDto> {
    const { names, sources } = lookups;
    const finance = hasAccess(viewer);
    const own = same(row.requestedBy, viewer.userId);
    const source = await sources.byId(row.bankSourceId);
    const recordedSource = same(source.recordedBy, viewer.userId);
    const waiting = row.status === "requested";
    return {
      id: row.id,
      paymentId: row.paymentId,
      creditNoteDocumentId: row.creditNoteDocumentId,
      creditNoteReference: row.creditNoteReference,
      amountPence: row.amountPence,
      reason: row.reason,
      destination: { sortCode: row.sortCode, accountLast4: row.accountLast4 },
      sourceRecordedBy: await names.person(source.recordedBy),
      sourceRecordedAt: source.recordedAt.toISOString(),
      status: row.status,
      requestedBy: await names.person(row.requestedBy),
      requestedAt: row.requestedAt.toISOString(),
      approvedBy: row.approvedBy ? await names.person(row.approvedBy) : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      paidOn: row.paidOn,
      recordedAt: row.recordedAt?.toISOString() ?? null,
      withdrawnBy: row.withdrawnBy ? await names.person(row.withdrawnBy) : null,
      withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
      books: row.books
        ? {
            outcome: row.books.outcome,
            rehearsal: row.books.rehearsal,
            message:
              row.books.outcome === "rejected"
                ? "Books did not take this refund. A person will look at it."
                : null,
          }
        : null,
      canApprove: finance && waiting && !own && !recordedSource,
      canRecord: finance && row.status === "approved",
      canWithdraw: finance && waiting,
      approveRefusal:
        finance && waiting
          ? own
            ? msg("approver_is_requester")
            : recordedSource
              ? msg("approver_recorded_source")
              : null
          : null,
    };
  }

  private async auditDto(
    entry: DirectBankRefundAuditRow,
    names: NameCache,
  ): Promise<DirectBankRefundAuditEntryDto> {
    const code = entry.action === "refused" ? entry.detail.code : undefined;
    return {
      id: entry.id,
      action: entry.action,
      actor: entry.actorId ? await names.person(entry.actorId) : null,
      message:
        typeof code === "string" && code in CODES ? msg(code as DirectBankRefundRefusalCode) : null,
      occurredAt: entry.occurredAt.toISOString(),
    };
  }
}

type Account = { sortCode: string; accountNumber: string };
type Lookups = { names: NameCache; sources: SourceCache };

/** The payment's received money and what has left it, as the domain's cap reads them. */
function basisOf(payment: PaymentRefundFacts, otherRefundsPence: number) {
  return {
    receivedPence: payment.receivedPence,
    // Other bank refunds, and what Stripe has given back (a part refund leaves no refund id).
    otherRefundsPence: otherRefundsPence + payment.stripeRefundedPence,
    movedToReinvoicePence: payment.movedToReinvoicePence,
  };
}

/** Why this payment cannot be refunded by bank at all, or null. */
function refusalForPayment(
  payment: PaymentRefundFacts,
  basis: ReturnType<typeof basisOf>,
): DirectBankRefundRefusalCode | null {
  if (!payment.bankTransfer) return "payment_not_bank_transfer";
  if (payment.stripeRefunded || payment.refundedInOtherCurrency) return "payment_already_refunded";
  if (payment.receivedPence <= 0 || paymentRefundablePence(basis) <= 0) {
    return "payment_not_received";
  }
  return null;
}

function hasAccess(actor: DirectBankRefundActor): boolean {
  return userHasAccessTo(actor.role, actor.staffRoles, DIRECT_BANK_REFUND_ACCESS);
}

const msg = directBankRefundMessage;
const CODES = Object.freeze(
  Object.fromEntries(
    (
      [
        "approver_is_requester",
        "exceeds_refundable",
        "source_account_missing",
        "credit_note_not_issued",
        "credit_note_not_cancelling",
        "refund_exists_for_credit_note",
        "payment_not_for_credit_note",
        "credit_note_missing",
        "payment_missing",
        "refund_not_approved",
        "bad_date",
        "bad_amount",
        "bad_reason",
        "idempotency_key_in_use",
        "already_approved",
        "not_approved",
        "bad_actor",
        "different_account_on_record",
        "already_withdrawn",
        "payment_not_bank_transfer",
        "payment_not_received",
        "payment_already_refunded",
        "approver_recorded_source",
        "source_has_active_refund",
        "source_unchanged",
        "source_sealing_unavailable",
        "bad_withdrawal",
        "approved_cannot_withdraw",
      ] satisfies (DirectBankRefundRefusalCode | DirectBankRefundCode)[]
    ).map((c) => [c, true]),
  ),
) as Record<string, true>;

function mask(source: { sortCode: string; accountLast4: string }) {
  return { sortCode: source.sortCode, accountLast4: source.accountLast4 };
}

/** The domain's view of a stored refund; its steps are taken from the stored columns. */
function toDomain(
  row: DirectBankRefundRow,
  account: { sortCode: string; accountNumber: string },
): DirectBankRefund {
  const base = {
    idempotencyKey: row.idempotencyKey,
    creditNoteReference: row.creditNoteReference,
    amountPence: row.amountPence as Pence,
    account,
    reason: row.reason,
    requestedBy: row.requestedBy,
    audit: [],
  };
  if (row.status === "requested" || row.status === "withdrawn") {
    return { ...base, status: "requested" };
  }
  const approvedBy = row.approvedBy ?? "";
  if (row.status === "approved") return { ...base, status: "approved", approvedBy };
  return {
    ...base,
    status: "recorded",
    approvedBy,
    books: {
      creditNoteReference: row.creditNoteReference,
      amountPence: row.amountPence as Pence,
      paidOn: row.paidOn ?? "",
    },
  };
}

/** Staff names for the list and the trail, read once each. */
class NameCache {
  private readonly names = new Map<string, Promise<string>>();
  constructor(private readonly users: Pick<IUserRepository, "findById">) {}
  async person(id: string): Promise<{ id: string; name: string }> {
    let name = this.names.get(id);
    if (!name) {
      name = this.users.findById(id).then((u) => u?.name ?? "Staff member");
      this.names.set(id, name);
    }
    return { id, name: await name };
  }
}

/** Sending account records by id, read once each (who recorded the account a refund is locked to). */
class SourceCache {
  private readonly sources = new Map<string, Promise<BankSourceRow>>();
  constructor(private readonly refunds: Pick<IDirectBankRefundRepository, "findBankSourceById">) {}
  byId(id: string): Promise<BankSourceRow> {
    let source = this.sources.get(id);
    if (!source) {
      source = this.refunds.findBankSourceById(id).then((found) => {
        if (!found) throw new Error(`payment_bank_source ${id} is missing`);
        return found;
      });
      this.sources.set(id, source);
    }
    return source;
  }
}
