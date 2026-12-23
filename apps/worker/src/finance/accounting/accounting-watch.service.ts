import {
  INVOICE_DELAYED_AFTER_MS,
  type TargetMode,
  booksTargetMode,
  legalEntityFor,
} from "@auction/accounting-domain";
import {
  LONDON_WORKING_CALENDAR,
  type WorkingCalendar,
  workingMinutesBetween,
} from "@auction/domain";
import type {
  IAccountingAttentionReader,
  IAccountingSourceSettingReader,
} from "@auction/persistence/interfaces";
import { ACCOUNTING_ALERTS, type AccountingAlertSink } from "./accounting-alerts.js";

/** One working day, 09:00 to 18:00 London, in minutes. */
export const WORKING_DAY_MINUTES = 9 * 60;

/**
 * How long a queued document may wait unclaimed before the sender counts as stopped. The sender
 * runs every couple of seconds with the projectors; a quarter of an hour is far past any backlog.
 */
export const SENDER_MISSED_AFTER_MS = 15 * 60_000;

/**
 * How long a payment may wait for its invoice before someone is told. It waits without using an
 * attempt, so a refused or held invoice would otherwise hold it silently.
 */
export const PAYMENT_WAITING_AFTER_MS = 6 * 60 * 60_000;

/**
 * How long an issued Shop outside-UK delivery invoice may wait for the order payment's rest to be
 * applied to it. The step runs after every send; hours mean Books' answer keeps failing or the
 * payment is refused.
 */
export const REMAINDER_UNSETTLED_AFTER_MS = 6 * 60 * 60_000;

/**
 * How long the nightly Books status check may go without finishing a run before someone is told:
 * a night and a couple of hours' grace for a run retried once.
 */
export const STATUS_CHECK_MISSED_AFTER_MS = 26 * 60 * 60_000;

/**
 * How long a refund reversal may wait for a credit note whose outcome is not known (being sent, or
 * Books' answer lost) before someone is told. It waits without using up delivery attempts, so it
 * is never dead-lettered and would otherwise wait silently.
 */
export const REFUND_REVERSAL_STUCK_AFTER_MS = 6 * 60 * 60_000;

/** At most this many stuck refund reversals are read per run (oldest first). */
export const STUCK_REVERSALS_READ_LIMIT = 50;

export interface AccountingWatchDeps {
  readonly attention: IAccountingAttentionReader;
  readonly settings: IAccountingSourceSettingReader;
  /** The modes the sender serves (its adapters); a document aimed elsewhere is not its to send. */
  readonly senderModes: readonly TargetMode[];
  readonly alerts: AccountingAlertSink;
  readonly now: () => Date;
  readonly calendar?: WorkingCalendar;
  /**
   * The nightly status check's runs. With no run ever finished, the window starts at the first
   * run ever started, a stored time no restart moves. Only when no run has ever started does it
   * fall back to `expectedSince` (the worker's start), so a check whose cron never fires is told
   * by its Sentry cron monitor, not by this alert, while the worker restarts within a night.
   */
  readonly statusRuns?: {
    readonly lastFinishedRunAt: () => Promise<Date | null>;
    readonly firstStartedRunAt: () => Promise<Date | null>;
    readonly expectedSince: Date;
  };
}

export interface WatchResult {
  readonly needsPersonOverdue: boolean;
  readonly senderMissed: boolean;
  readonly bidInvoiceDelayed: boolean;
  readonly paymentWaiting: boolean;
  readonly remainderDelayed: boolean;
  readonly statusCheckMissed: boolean;
  readonly creditNoteRefundDelayed: boolean;
  /** Refund reversals waiting past the threshold now, and how many were raised by this run. */
  readonly refundReversalsStuck: { readonly waiting: number; readonly raised: number };
}

/**
 * Checks the Books document queue for what a person should know about: a document that has
 * waited for a person for more than one working day, documents the sender should have taken
 * long ago (it has stopped, or is failing before it claims), buyers' Bid invoices still being
 * prepared after 30 minutes, payments still waiting for their invoice after six hours, and Shop
 * delivery invoices issued six hours ago whose payment's rest is not applied yet, and refunds'
 * credit notes issued six hours ago whose money is not refunded in Books yet. Runs as a cron; each run raises at most one alert of each kind, with
 * the count and the oldest time. Refund reversals waiting more than six hours for a credit note
 * to settle are the exception: each is raised on its own, once.
 */
export class AccountingWatch {
  /**
   * The stuck refund reversals already raised (by delivery), so each is raised once, not every
   * run. Kept for the worker's life: a restart raises each one still stuck once more.
   */
  private readonly raisedReversals = new Set<number>();

  constructor(private readonly deps: AccountingWatchDeps) {}

  async check(): Promise<WatchResult> {
    const now = this.deps.now();
    const modes = await this.activeModes();
    const attention = await this.deps.attention.read(modes);
    const calendar = this.deps.calendar ?? LONDON_WORKING_CALENDAR;

    const oldestPerson = attention.needsPerson.oldestSince;
    const needsPersonOverdue =
      oldestPerson !== null &&
      workingMinutesBetween(calendar, oldestPerson, now) > WORKING_DAY_MINUTES;
    if (needsPersonOverdue) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.needsPersonOverdue, {
        count: attention.needsPerson.count,
        oldestSince: oldestPerson.toISOString(),
        page: "/admin/finance/accounting",
      });
    }

    const oldestPending = attention.pending.oldestSince;
    const senderMissed =
      oldestPending !== null && now.getTime() - oldestPending.getTime() > SENDER_MISSED_AFTER_MS;
    if (senderMissed) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.senderMissed, {
        count: attention.pending.count,
        oldestSince: oldestPending.toISOString(),
        modes,
      });
    }
    // The buyer's card turns to "taking longer than usual" at the same point, and says we know.
    const delayed = await this.deps.attention.delayedBidInvoices(
      modes,
      new Date(now.getTime() - INVOICE_DELAYED_AFTER_MS),
    );
    const bidInvoiceDelayed = delayed.count > 0 && delayed.oldestSince !== null;
    if (bidInvoiceDelayed) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.bidInvoiceDelayed, {
        legalEntity: legalEntityFor("bid"),
        count: delayed.count,
        oldestSince: delayed.oldestSince?.toISOString(),
        modes,
        page: "/admin/finance/accounting",
      });
    }
    // A payment held by its invoice for hours: the same delayed-accounting alert, for payments,
    // raised for each company that has any (Bid's are London Auction Xchange's, Shop's London Art
    // Exchange's).
    const waiting = await this.deps.attention.waitingPayments(
      modes,
      new Date(now.getTime() - PAYMENT_WAITING_AFTER_MS),
    );
    let paymentWaiting = false;
    for (const company of waiting) {
      if (company.count === 0 || company.oldestSince === null) continue;
      paymentWaiting = true;
      this.deps.alerts.raise(ACCOUNTING_ALERTS.bidInvoiceDelayed, {
        legalEntity: company.legalEntity,
        documentType: "payment",
        count: company.count,
        oldestSince: company.oldestSince.toISOString(),
        modes,
        page: "/admin/finance/accounting?tab=waiting",
      });
    }
    // A Shop delivery invoice issued hours ago whose payment's rest is still not applied to it.
    const unsettled = await this.deps.attention.unsettledRemainders(
      modes,
      new Date(now.getTime() - REMAINDER_UNSETTLED_AFTER_MS),
    );
    const remainderDelayed = unsettled.count > 0 && unsettled.oldestSince !== null;
    if (remainderDelayed) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.shopRemainderDelayed, {
        legalEntity: legalEntityFor("shop"),
        documentType: "invoice",
        count: unsettled.count,
        oldestSince: unsettled.oldestSince?.toISOString(),
        modes,
        page: "/admin/finance/accounting",
      });
    }
    const statusCheckMissed = await this.statusCheckMissed(modes, now);
    // A refund's credit note issued hours ago whose money is still not refunded in Books.
    const unrefunded = await this.deps.attention.unrefundedCreditNotes(
      modes,
      new Date(now.getTime() - REMAINDER_UNSETTLED_AFTER_MS),
    );
    const creditNoteRefundDelayed = unrefunded.count > 0 && unrefunded.oldestSince !== null;
    if (creditNoteRefundDelayed) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.creditNoteRefundDelayed, {
        documentType: "credit_note",
        count: unrefunded.count,
        oldestSince: unrefunded.oldestSince?.toISOString(),
        modes,
        page: "/admin/finance/accounting?tab=issued",
      });
    }
    const refundReversalsStuck = await this.stuckRefundReversals(now);
    return {
      needsPersonOverdue,
      senderMissed,
      bidInvoiceDelayed,
      paymentWaiting,
      remainderDelayed,
      statusCheckMissed,
      creditNoteRefundDelayed,
      refundReversalsStuck,
    };
  }

  /**
   * Raises each refund reversal queued more than six hours ago and now waiting for a credit note to
   * settle, once per delivery: the next runs leave it alone while it still waits. One that settled is forgotten.
   */
  private async stuckRefundReversals(now: Date): Promise<WatchResult["refundReversalsStuck"]> {
    const stuck = await this.deps.attention.stuckRefundReversals(
      new Date(now.getTime() - REFUND_REVERSAL_STUCK_AFTER_MS),
      STUCK_REVERSALS_READ_LIMIT,
    );
    // Capped at the oldest STUCK_REVERSALS_READ_LIMIT: newer ones are raised only once some settle.
    // Oldest first, so a full page still holds every one raised before; only a short page shows
    // which have settled.
    if (stuck.length < STUCK_REVERSALS_READ_LIMIT) {
      const still = new Set(stuck.map((s) => s.deliveryId));
      for (const id of this.raisedReversals) if (!still.has(id)) this.raisedReversals.delete(id);
    }
    let raised = 0;
    for (const reversal of stuck) {
      // The set holds ids only: a lastError flip (credit_in_flight <-> credit_missing) is raised again.
      if (this.raisedReversals.has(reversal.deliveryId)) continue;
      this.raisedReversals.add(reversal.deliveryId);
      raised += 1;
      this.deps.alerts.raise(ACCOUNTING_ALERTS.refundReversalStuck, {
        deliveryId: reversal.deliveryId,
        sourceEvent: `domain_event:${reversal.eventId}`,
        eventType: reversal.eventType,
        waitingSince: reversal.waitingSince.toISOString(),
        lastError: reversal.lastError,
        page: "/admin/finance/accounting",
      });
    }
    return { waiting: stuck.length, raised };
  }

  /** Raised while Books is aimed at and no nightly status check has finished for too long. */
  private async statusCheckMissed(modes: readonly TargetMode[], now: Date): Promise<boolean> {
    const runs = this.deps.statusRuns;
    if (!runs || modes.length === 0) return false;
    const last = await runs.lastFinishedRunAt();
    const since = last ?? (await runs.firstStartedRunAt()) ?? runs.expectedSince;
    const missed = now.getTime() - since.getTime() > STATUS_CHECK_MISSED_AFTER_MS;
    if (missed) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.statusCheckMissed, {
        lastFinishedAt: last?.toISOString() ?? null,
        modes,
      });
    }
    return missed;
  }

  /**
   * The modes the sender should be sending in now: those it serves that some product aims Books
   * at. With Books off (or the switch unreadable) none, so nothing counts as missed.
   */
  private async activeModes(): Promise<TargetMode[]> {
    const config = await this.deps.settings.read();
    if (!config.ok) return [];
    const aimed = new Set(
      Object.values(config.value)
        .map((product) => booksTargetMode(product))
        .filter((mode): mode is TargetMode => mode !== null),
    );
    return this.deps.senderModes.filter((mode) => aimed.has(mode));
  }
}
