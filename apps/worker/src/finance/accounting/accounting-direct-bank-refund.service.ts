import {
  type CreditNoteRefundPort,
  type TargetMode,
  asBooked,
  booksTargetMode,
  planBankCreditNoteRefund,
} from "@auction/accounting-domain";
import type {
  DirectBankRefundBooksRecord,
  DirectBankRefundDue,
  IAccountingSourceSettingReader,
  IDirectBankRefundBooks,
} from "@auction/persistence/interfaces";
import { ACCOUNTING_ALERTS, type AccountingAlertSink } from "./accounting-alerts.js";

const DEFAULT_BATCH = 10;

export interface AccountingDirectBankRefundLog {
  info(details: Record<string, unknown>, message: string): void;
  warn(details: Record<string, unknown>, message: string): void;
}

export interface AccountingDirectBankRefundDeps {
  readonly refunds: IDirectBankRefundBooks;
  readonly settings: IAccountingSourceSettingReader;
  /** The refund port of each mode the sender serves (the same adapters it sends through). */
  readonly portsByMode: Readonly<Partial<Record<TargetMode, CreditNoteRefundPort>>>;
  readonly log: AccountingDirectBankRefundLog;
  /** Where a refused refund is reported (`accounting_direct_bank_refund_refused`). */
  readonly alerts?: AccountingAlertSink;
  readonly batch?: number;
}

export interface DirectBankRefundTick {
  readonly refunded: number;
  readonly refused: number;
}

/**
 * After the sender: a direct bank refund that staff recorded as paid is recorded in Books once,
 * as a refund of the credit note that cancelled the invoice, paid from the bank account.
 *
 * - Planned from the stored credit note and the refund's own amount and day
 *   (`planBankCreditNoteRefund`); only recorded refunds are listed, never a requested or merely
 *   approved one.
 * - The step runs while this worker holds the refund row, and its answer is written in the same
 *   transaction, so it is recorded once whichever worker runs it. The adapter reads the credit
 *   note's refunds first, so an answer that was lost is `already_refunded`, never a second refund.
 * - An answer we cannot read records nothing: the next run looks again.
 * - A refused refund (or one that cannot be planned) holds the credit note for a person in the
 *   same transaction and raises an alert. Logs name the refund and credit note, never an account.
 */
export class AccountingDirectBankRefund {
  private readonly batch: number;

  constructor(private readonly deps: AccountingDirectBankRefundDeps) {
    this.batch = deps.batch ?? DEFAULT_BATCH;
  }

  async tick(): Promise<DirectBankRefundTick> {
    const modes = await this.activeModes();
    if (modes.length === 0) return { refunded: 0, refused: 0 };
    const { due, unreadable } = await this.deps.refunds.listDue(modes, this.batch);
    for (const id of unreadable) {
      this.deps.log.warn({ documentId: id }, "accounting_direct_bank_refund_unreadable");
    }
    let refunded = 0;
    let refused = 0;
    for (const item of due) {
      const outcome = await this.settle(item);
      if (outcome === "refunded") refunded += 1;
      if (outcome === "rejected") refused += 1;
    }
    return { refunded, refused };
  }

  /** Bank refunds are Bid buyer refunds: the mode is the one Bid's source aims at. */
  private async activeModes(): Promise<TargetMode[]> {
    const config = await this.deps.settings.read();
    if (!config.ok) return [];
    const mode = booksTargetMode(config.value.bid);
    return mode !== null && this.deps.portsByMode[mode] ? [mode] : [];
  }

  private async settle(
    item: DirectBankRefundDue,
  ): Promise<DirectBankRefundBooksRecord["outcome"] | null> {
    const { refund, creditNote } = item;
    const mode = creditNote.target?.mode;
    const port = mode ? this.deps.portsByMode[mode] : undefined;
    if (!port || !mode) return null;
    let settled: DirectBankRefundBooksRecord | null = null;
    const ran = await this.deps.refunds.settleExclusively(refund.id, async () => {
      const plan =
        refund.paidOn === null
          ? null
          : planBankCreditNoteRefund({
              creditNote: asBooked(creditNote),
              amountPence: refund.amountPence,
              paidOn: refund.paidOn,
            });
      if (plan === null || !plan.ok) {
        settled = {
          outcome: "rejected",
          rehearsal: mode === "dry_run",
          reason: `accounting_direct_bank_refund_${plan && !plan.ok ? plan.refusal.code : "not_paid"}`,
        };
        return settled;
      }
      const outcome = await port.refundCreditNote(plan.value);
      if (outcome.status === "unknown") {
        this.deps.log.warn(
          { refundId: refund.id, mode, detail: outcome.detail ?? null },
          "accounting_direct_bank_refund_unknown",
        );
        return null;
      }
      settled =
        outcome.status === "rejected"
          ? { outcome: "rejected", rehearsal: mode === "dry_run", reason: outcome.reason }
          : { outcome: outcome.status, rehearsal: outcome.rehearsal };
      return settled;
    });
    const record = settled as DirectBankRefundBooksRecord | null;
    if (ran !== "settled" || record === null) return null;
    const details = {
      refundId: refund.id,
      creditNoteReference: refund.creditNoteReference,
      mode,
    };
    if (record.outcome === "rejected") {
      const withReason = { ...details, reason: record.reason ?? null };
      if (this.deps.alerts) {
        this.deps.alerts.raise(ACCOUNTING_ALERTS.directBankRefundRefused, withReason);
      } else {
        this.deps.log.warn(withReason, "accounting_direct_bank_refund_refused");
      }
    } else {
      this.deps.log.info(
        { ...details, outcome: record.outcome, rehearsal: record.rehearsal },
        "accounting_direct_bank_refunded",
      );
    }
    return record.outcome === "already_refunded" ? "refunded" : record.outcome;
  }
}
