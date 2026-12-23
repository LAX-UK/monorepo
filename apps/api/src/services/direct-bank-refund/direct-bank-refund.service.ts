import {
  type DirectBankRefund,
  type DirectBankRefundCode,
  type DirectBankRefundRefusalCode,
  type Pence,
  approveDirectBankRefund,
  directBankRefundMessage,
  lockRefundDestination,
  recordDirectBankRefundInBooks,
  requestDirectBankRefund,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import type {
  DirectBankRefundAuditRow,
  DirectBankRefundRow,
  IDirectBankRefundRepository,
  ITransactionRunner,
  IUserRepository,
} from "@auction/persistence/interfaces";
import {
  DIRECT_BANK_REFUND_ACCESS,
  type StaffRoles,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import type {
  BankSourceRecordedDto,
  DirectBankRefundAuditEntryDto,
  DirectBankRefundDetailDto,
  DirectBankRefundDto,
  DirectBankRefundStatusDto,
  EligibleBankRefundDto,
  RecordBankSourceBody,
  RecordDirectBankRefundBody,
  RequestDirectBankRefundBody,
} from "@auction/validators";

export type DirectBankRefundActor = {
  readonly userId: string;
  readonly role: UserRole;
  readonly staffRoles: StaffRoles | undefined;
};

/** The refusals' HTTP status: not found, bad input, and everything else a conflict with the record. */
function statusOf(code: DirectBankRefundRefusalCode): 400 | 403 | 404 | 409 {
  switch (code) {
    case "refund_not_found":
    case "credit_note_missing":
    case "payment_missing":
      return 404;
    case "approver_is_requester":
      return 403;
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
  readonly status: 400 | 403 | 404 | 409;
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
  readonly transactions: ITransactionRunner;
  readonly users: Pick<IUserRepository, "findById">;
  readonly log?: DirectBankRefundLog;
  readonly now?: () => Date;
};

const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const asDatabase = (tx: unknown) => tx as Database;
const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/**
 * Bank refunds for money paid outside Stripe, straight back to the account it came from.
 *
 * - The destination is never an input. It is the sending account on record for the payment
 *   (`payment_bank_source`), run through the domain's `lockRefundDestination` by
 *   `requestDirectBankRefund`; the table also locks it with a composite key. Responses and logs
 *   carry the sort code and the last four digits only.
 * - Each step (request, approve, record) is one database transaction that locks the credit note's
 *   document row first and the refund row second. Nothing else is locked, so the global order
 *   (lot, invoice, payments sorted, task keys sorted) cannot be crossed, and no Stripe or other
 *   network call is made in or out of these transactions.
 * - Every rule is the domain's (`buyer-default-rules.ts`): the requester cannot approve, the cap is
 *   the credit note's gross less the other approved or recorded refunds, taken under the lock.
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
    const names = new NameCache(this.deps.users);
    return Promise.all(rows.map((row) => this.toDto(row, viewer, names)));
  }

  async get(viewer: DirectBankRefundActor, refundId: string): Promise<DirectBankRefundDetailDto> {
    const row = await this.deps.refunds.findById(refundId);
    if (!row) throw new DirectBankRefundError("refund_not_found");
    const names = new NameCache(this.deps.users);
    const audit = await this.deps.refunds.listAudit(row.id);
    return {
      ...(await this.toDto(row, viewer, names)),
      audit: await Promise.all(audit.map((entry) => this.auditDto(entry, names))),
    };
  }

  /** What the request form shows first: the locked destination and the credit notes it may use. */
  async eligible(paymentId: string): Promise<EligibleBankRefundDto> {
    const { refunds } = this.deps;
    const facts = await refunds.findCreditNotesForPayment(paymentId);
    if (!facts.paymentFound) {
      return { paymentId, destination: null, creditNotes: [], refusal: msg("payment_missing") };
    }
    const source = await refunds.findBankSource(paymentId);
    const destination = source
      ? { sortCode: source.sortCode, accountLast4: source.accountLast4 }
      : null;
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
              : !source
                ? "source_account_missing"
                : null;
        return {
          documentId: note.documentId,
          reference: note.reference,
          grossPence: note.grossPence,
          refundablePence: Math.max(0, note.grossPence - taken),
          state: note.state,
          requestable: refusal === null,
          refusal: refusal ? msg(refusal) : null,
        };
      }),
    );
    return {
      paymentId,
      destination,
      creditNotes,
      refusal: source ? null : msg("source_account_missing"),
    };
  }

  // ------------------------------------------------------------------------------------------
  // The known sending account
  // ------------------------------------------------------------------------------------------

  /**
   * Records where a payment's money came from. This is the only place an account number is
   * typed, and it is the source, never a refund's destination. The same account again is
   * unchanged; a different one is refused, never replaced. Nothing returns or logs the number.
   */
  async recordBankSource(
    actor: DirectBankRefundActor,
    paymentId: string,
    body: RecordBankSourceBody,
  ): Promise<BankSourceRecordedDto> {
    this.assertAccess(actor);
    const locked = lockRefundDestination({
      rail: "direct_bank",
      sender: { sortCode: body.sortCode, accountNumber: body.accountNumber },
    });
    if (!locked.ok) throw new DirectBankRefundError("bad_account");
    if (locked.value.via !== "direct_bank") throw new DirectBankRefundError("not_direct_bank");
    const account = locked.value.account;
    const found = await this.deps.refunds.findCreditNotesForPayment(paymentId);
    if (!found.paymentFound) throw new DirectBankRefundError("payment_missing");
    const result = await this.deps.refunds.recordBankSource({
      paymentId,
      sortCode: account.sortCode,
      accountNumber: account.accountNumber,
      recordedBy: actor.userId,
    });
    if (result.kind === "different_account_on_record") {
      throw new DirectBankRefundError("different_account_on_record", {
        paymentId,
        onRecord: mask(result.source),
      });
    }
    this.deps.log?.info(
      { paymentId, destination: mask(result.source), result: result.kind },
      "bank_refund_source_recorded",
    );
    return { paymentId, destination: mask(result.source), result: result.kind };
  }

  // ------------------------------------------------------------------------------------------
  // Request, approve, record
  // ------------------------------------------------------------------------------------------

  async request(
    actor: DirectBankRefundActor,
    body: RequestDirectBankRefundBody,
    idempotencyKey: string,
  ): Promise<DirectBankRefundDto> {
    this.assertAccess(actor);
    const row = await this.refusalsAudited(
      { actor, idempotencyKey, refundId: null, facts: { paymentId: body.paymentId } },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.requestIn(asDatabase(tx), actor, body, idempotencyKey),
        ),
    );
    return this.toDto(row, actor, new NameCache(this.deps.users));
  }

  private async requestIn(
    tx: Database,
    actor: DirectBankRefundActor,
    body: RequestDirectBankRefundBody,
    idempotencyKey: string,
  ): Promise<DirectBankRefundRow> {
    const { refunds } = this.deps;
    const facts = await refunds.findCreditNotesForPayment(body.paymentId, tx);
    if (!facts.paymentFound) throw new DirectBankRefundError("payment_missing");
    const listed = facts.notes.find((n) => same(n.documentId, body.creditNoteDocumentId));
    if (!listed) {
      const other = await refunds.findCreditNote(body.creditNoteDocumentId, tx);
      throw new DirectBankRefundError(
        other ? "payment_not_for_credit_note" : "credit_note_missing",
      );
    }
    // The credit note's row first; the refund row follows. No other row is locked here.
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
    const source = await refunds.findBankSourceWithNumber(body.paymentId, tx);
    if (!source) throw new DirectBankRefundError("source_account_missing");

    const others = await refunds.othersApprovedOrRecordedPence(note.documentId, NIL_UUID, tx);
    const at = this.now();
    const planned = requestDirectBankRefund({
      idempotencyKey,
      creditNoteReference: note.reference,
      refundablePence: (note.grossPence - others) as Pence,
      amountPence: body.amountPence as Pence,
      // The account is the one on record; the request has no account of its own to offer.
      source: {
        rail: "direct_bank",
        sender: { sortCode: source.sortCode, accountNumber: source.accountNumber },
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
        bankSourceId: source.id,
        sortCode: source.sortCode,
        accountLast4: source.accountLast4,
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
    if (inserted.created) {
      await refunds.appendAudit(
        {
          refundId: inserted.refund.id,
          idempotencyKey,
          action: "requested",
          actorId: actor.userId,
          detail: { amountPence: inserted.refund.amountPence, destination: mask(source) },
          occurredAt: at,
        },
        tx,
      );
      this.deps.log?.info(
        { refundId: inserted.refund.id, destination: mask(source) },
        "bank_refund_requested",
      );
    }
    return inserted.refund;
  }

  async approve(actor: DirectBankRefundActor, refundId: string): Promise<DirectBankRefundDto> {
    this.assertAccess(actor);
    const row = await this.refusalsAudited(
      { actor, idempotencyKey: null, refundId, facts: {} },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.approveIn(asDatabase(tx), actor, refundId),
        ),
    );
    return this.toDto(row, actor, new NameCache(this.deps.users));
  }

  private async approveIn(
    tx: Database,
    actor: DirectBankRefundActor,
    refundId: string,
  ): Promise<DirectBankRefundRow> {
    const { refunds } = this.deps;
    const { row, domain, grossPence, othersPence } = await this.lockedForStep(tx, refundId);
    const at = this.now();
    const result = approveDirectBankRefund(domain, {
      approverId: actor.userId,
      at: at.toISOString(),
      refundablePence: (grossPence - othersPence) as Pence,
    });
    if (!result.ok)
      throw new DirectBankRefundError(result.refusal.code, { amountPence: row.amountPence });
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
      { actor, idempotencyKey: null, refundId, facts: {} },
      () =>
        this.deps.transactions.runInTransaction((tx) =>
          this.recordIn(asDatabase(tx), actor, refundId, body),
        ),
    );
    return this.toDto(row, actor, new NameCache(this.deps.users));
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

  /** Credit note row, then refund row; the domain's view of the refund; and the cap's inputs. */
  private async lockedForStep(tx: Database, refundId: string) {
    const { refunds } = this.deps;
    const unlocked = await refunds.findById(refundId, tx);
    if (!unlocked) throw new DirectBankRefundError("refund_not_found");
    await refunds.lockCreditNote(unlocked.creditNoteDocumentId, tx);
    const row = await refunds.findByIdForUpdate(refundId, tx);
    if (!row) throw new DirectBankRefundError("refund_not_found");
    const note = await refunds.findCreditNote(row.creditNoteDocumentId, tx);
    if (!note) throw new DirectBankRefundError("credit_note_missing");
    const source = await refunds.findBankSourceWithNumber(row.paymentId, tx);
    if (!source) throw new DirectBankRefundError("source_account_missing");
    const othersPence = await refunds.othersApprovedOrRecordedPence(
      row.creditNoteDocumentId,
      row.id,
      tx,
    );
    return {
      row,
      domain: toDomain(row, { sortCode: source.sortCode, accountNumber: source.accountNumber }),
      grossPence: note.grossPence,
      creditNoteState: note.state,
      othersPence,
    };
  }

  // ------------------------------------------------------------------------------------------
  // Refusals and the audit trail
  // ------------------------------------------------------------------------------------------

  /**
   * Runs one step; when it is refused, its transaction has rolled back, so the refusal is written
   * to the audit trail on its own before the error goes on. A refusal that names no refund
   * (nothing was found) leaves no row to attach to and is not written.
   */
  private async refusalsAudited<T>(
    context: {
      actor: DirectBankRefundActor;
      idempotencyKey: string | null;
      refundId: string | null;
      facts: Record<string, unknown>;
    },
    step: () => Promise<T>,
  ): Promise<T> {
    try {
      return await step();
    } catch (error) {
      if (error instanceof DirectBankRefundError && error.code !== "refund_not_found") {
        await this.deps.refunds.appendAudit({
          refundId: context.refundId,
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

  private async toDto(
    row: DirectBankRefundRow,
    viewer: DirectBankRefundActor,
    names: NameCache,
  ): Promise<DirectBankRefundDto> {
    const finance = hasAccess(viewer);
    const own = same(row.requestedBy, viewer.userId);
    return {
      id: row.id,
      paymentId: row.paymentId,
      creditNoteDocumentId: row.creditNoteDocumentId,
      creditNoteReference: row.creditNoteReference,
      amountPence: row.amountPence,
      reason: row.reason,
      destination: { sortCode: row.sortCode, accountLast4: row.accountLast4 },
      status: row.status,
      requestedBy: await names.person(row.requestedBy),
      requestedAt: row.requestedAt.toISOString(),
      approvedBy: row.approvedBy ? await names.person(row.approvedBy) : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      paidOn: row.paidOn,
      recordedAt: row.recordedAt?.toISOString() ?? null,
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
      canApprove: finance && row.status === "requested" && !own,
      canRecord: finance && row.status === "approved",
      approveRefusal:
        finance && row.status === "requested" && own ? msg("approver_is_requester") : null,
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
  if (row.status === "requested") return { ...base, status: "requested" };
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
