import { effectiveCeiling, minorUnitsToMoneyString, parseMoneyToMinorUnits } from "@auction/domain";
import {
  BidInvoiceLotMovedError,
  type CreateNotificationRow,
  type IBidCeilingReader,
  type IInvoiceRefusalRecorder,
  type ILegalEntityRepository,
  type ILotFulfilmentPaymentHook,
  type ILotRepository,
  type IPaymentWriteRepository,
  type IUserRepository,
  type NotificationPayload,
  type RaisedInvoice,
} from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { gbpPenceToMajorString } from "./decimal-money.js";
import type { DomainEventPublishInput } from "./domain-event-sink-port.js";
import { ensureXeroInvoiceForPayment } from "./ensure-xero-invoice.js";
import type { IInvoiceAccountingProvider } from "./interfaces/invoice-accounting.js";
import { InvoicePricingUnavailableError, type InvoiceRaiser } from "./invoice-raiser.js";
import { isOpenPaymentUniqueViolation } from "./is-open-payment-unique-violation.js";
import { type LotInvoiceNotRaisedReason, lotInvoiceFollowUp } from "./lot-invoice-outcome.js";
import { type IMoneyPathMetrics, noMoneyPathMetrics } from "./money-path-metrics.js";
import {
  type IInvoiceRecipients,
  paymentDueNoticeKey,
} from "./notifications/invoice-recipients.js";
import { OncePerDay } from "./once-per-day.js";
import { formatPaymentDueDate } from "./payment-due-date.js";
import type { PaymentTierPolicy } from "./payment-tier.policy.js";
import { resolveNewPaymentReviewDecision } from "./resolve-manual-review-reason.js";
import type { ISellerTermsAtRaise } from "./seller-terms-at-raise.js";
import type { ISettlementCompliancePolicy } from "./settlement-compliance.policy.js";

export type EnsureLotInvoiceResult = {
  created: boolean;
  reason?: LotInvoiceNotRaisedReason;
  paymentId?: string;
  lotId?: string;
  error?: string;
};

export interface ILotInvoiceNotificationOutbox {
  stageDispatch(input: {
    userId: string;
    payload: NotificationPayload;
    idempotencyKey: string;
  }): Promise<void>;
}

export interface ILotInvoiceNotificationFactory {
  createPaymentDue(
    lot: import("@auction/types").Lot,
    buyerId: string,
    input: { paymentId: string; amount: string; checkoutUrl: string | null; dueDate?: string },
  ): CreateNotificationRow;
}

export function notificationRowToPayload(row: CreateNotificationRow): NotificationPayload {
  return {
    type: row.type,
    title: row.title,
    message: row.message,
    lotId: row.lotId,
    submissionId: row.submissionId,
    legalEntityId: row.legalEntityId,
    ...(row.meta != null ? { meta: row.meta } : {}),
  };
}

/** The part of a structured logger this service writes to. */
export interface ILotInvoiceLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

const silentLotInvoiceLogger: ILotInvoiceLogger = { warn: () => {} };

export interface ILotInvoiceDomainEventPublisher {
  publish(event: DomainEventPublishInput): Promise<void>;
}

/**
 * Idempotently ensure a payment row (+ invoice staging) exists for a sold lot. The one
 * implementation behind the worker at lot end and the API backfill cron.
 *
 * The payment row is the invoice of record, so it is raised even when this process may not write
 * to Xero: the Xero step then defers itself and the invoice-creation retry writes it later.
 */
export class LotInvoiceInitiationService {
  constructor(
    private readonly lots: ILotRepository,
    private readonly invoiceRaiser: InvoiceRaiser,
    private readonly payments: IPaymentWriteRepository,
    private readonly settlementCompliance: ISettlementCompliancePolicy,
    private readonly paymentTierPolicy: PaymentTierPolicy,
    private readonly sellerTermsAtRaise: ISellerTermsAtRaise,
    private readonly accounting: IInvoiceAccountingProvider,
    private readonly notificationOutbox: ILotInvoiceNotificationOutbox,
    private readonly notificationFactory: ILotInvoiceNotificationFactory,
    private readonly domainEventSink: ILotInvoiceDomainEventPublisher,
    private readonly lotFulfilmentHooks: ILotFulfilmentPaymentHook | null,
    private readonly legalEntityRepository: ILegalEntityRepository | null,
    private readonly users: IUserRepository,
    private readonly recipients: IInvoiceRecipients,
    private readonly metrics: IMoneyPathMetrics = noMoneyPathMetrics,
    private readonly log: ILotInvoiceLogger = silentLotInvoiceLogger,
    private readonly staffAlerts: OncePerDay = new OncePerDay(),
    /**
     * The finance backstop of the bid ceiling. Both are wired in every running process; a caller
     * that passes neither (a test of another path) invoices as before.
     */
    private readonly bidCeilings: IBidCeilingReader | null = null,
    private readonly refusals: IInvoiceRefusalRecorder | null = null,
  ) {}

  /**
   * Whether the lot's hammer is above its effective bid ceiling, compared in whole pence. Such an
   * amount cannot come from a guarded bid, so it is held back for a person rather than invoiced
   * and sent to the books. A lot the ceiling reader cannot find falls back to the platform default.
   */
  private async hammerAboveCeiling(lot: Lot): Promise<{ hammer: string; ceiling: string } | null> {
    if (!this.bidCeilings) return null;
    const ceiling = (await this.bidCeilings.forLot(lot.id)) ?? effectiveCeiling({});
    const hammer = parseMoneyToMinorUnits(lot.currentPrice);
    if (hammer <= parseMoneyToMinorUnits(ceiling)) return null;
    return { hammer: minorUnitsToMoneyString(hammer), ceiling };
  }

  /**
   * Prices the invoice. When the sale cannot be read the job is retried, and every retry is
   * counted and logged with the lot, so a lot that stays unpriced shows up instead of retrying
   * unseen.
   */
  private async priceOrReport(lot: Lot) {
    try {
      return await this.invoiceRaiser.price(lot);
    } catch (error) {
      if (error instanceof InvoicePricingUnavailableError) {
        this.metrics.record("invoice_pricing_unavailable");
        console.error(
          JSON.stringify({
            msg: "invoice_pricing_unavailable",
            lotId: lot.id,
            saleId: lot.saleId,
            cause: error.cause instanceof Error ? error.cause.message : String(error.cause ?? ""),
          }),
        );
      }
      throw error;
    }
  }

  /**
   * `accounting: "defer"` leaves the accounting write to the caller, for a request that goes on to
   * open a checkout whose own step writes the invoices; lot end writes it here.
   */
  async ensureForLot(
    lotId: string,
    options: { accounting?: "write" | "defer" } = {},
  ): Promise<EnsureLotInvoiceResult> {
    const result = await this.ensure(lotId, options);
    this.reportIfStaffMustAct(result);
    return result;
  }

  /**
   * An owed invoice that cannot be raised until a person fixes the data is counted and logged with
   * its lot, whichever caller asked (lot end, the backfill, a payer's checkout, a re-offer). The
   * job retries every few minutes, so the log line repeats at most once a day per lot and reason in
   * a process; the finance inbox lists the lot until its invoice exists.
   */
  private reportIfStaffMustAct(result: EnsureLotInvoiceResult): void {
    if (result.created || !result.reason || lotInvoiceFollowUp(result.reason) !== "staff") return;
    this.metrics.record(`invoice_not_raised_${result.reason}`);
    if (!this.staffAlerts.firstToday(`${result.lotId}:${result.reason}`)) return;
    this.log.warn({ lotId: result.lotId, reason: result.reason }, "invoice_not_raised");
  }

  private async ensure(
    lotId: string,
    options: { accounting?: "write" | "defer" },
  ): Promise<EnsureLotInvoiceResult> {
    const lot = await this.lots.findById(lotId);
    if (!lot) {
      return { created: false, reason: "lot_not_found", lotId };
    }
    if (lot.status !== "ended") {
      return { created: false, reason: "lot_not_ended", lotId };
    }
    if (!lot.winnerId) {
      return { created: false, reason: "no_winner", lotId };
    }
    if (!lot.buyerLegalEntityId) {
      return { created: false, reason: "missing_buyer_legal_entity", lotId };
    }
    if (!lot.sellerLegalEntityId) {
      return { created: false, reason: "missing_seller_legal_entity", lotId };
    }

    const buyerId = lot.winnerId;
    // Any payer of the account may have started paying already, so look the payment up by account.
    const buyerAccountId = lot.buyerLegalEntityId;

    const existing = await this.payments.findOpenByLotAndBuyerAccount(lotId, buyerAccountId);
    if (existing) {
      return { created: false, reason: "payment_already_exists", paymentId: existing.id, lotId };
    }

    const priorRefund = await this.payments.findRefundedByLotAndBuyerAccount(lotId, buyerAccountId);
    if (priorRefund) {
      return { created: false, reason: "already_refunded", paymentId: priorRefund.id, lotId };
    }

    const refused = await this.hammerAboveCeiling(lot);
    if (refused) {
      await this.refusals?.recordAboveCeiling({
        lotId,
        hammer: refused.hammer,
        ceiling: refused.ceiling,
        buyerLegalEntityId: lot.buyerLegalEntityId,
      });
      return { created: false, reason: "hammer_above_bid_ceiling", lotId };
    }

    // A sale that cannot be read throws: the job is retried rather than raising a wrong total.
    const priced = await this.priceOrReport(lot);
    const amountPence = priced.totalPence;
    const amount = gbpPenceToMajorString(amountPence);

    // The limit only decides how a total is paid, never whether it is invoiced: a total above the
    // online limit is raised held for finance (see `needsManualReviewGate`) and paid by hand.
    if (this.paymentTierPolicy.validateCheckoutAmountPence(amountPence) === "invalid_amount") {
      return { created: false, reason: "invalid_payment_amount", lotId };
    }

    const sellerLegalEntityId = lot.sellerLegalEntityId;
    const sellerEntity =
      this.legalEntityRepository && sellerLegalEntityId
        ? await this.legalEntityRepository.findById(sellerLegalEntityId)
        : null;
    const sellerArchived = sellerEntity?.status === "archived";

    const reviewDecision = await resolveNewPaymentReviewDecision({
      buyerUserId: buyerId,
      amountPence,
      sellerArchived,
      paymentTierPolicy: this.paymentTierPolicy,
      settlementCompliance: this.settlementCompliance,
    });

    if (reviewDecision.complianceHold && reviewDecision.manualReviewReason) {
      this.metrics.record(`settlement_compliance_hold_${reviewDecision.manualReviewReason}`);
    }

    const { sellerTerms, platformFee } = await this.sellerTermsAtRaise.forInvoice({ lot, priced });

    let raised: RaisedInvoice;
    try {
      raised = await this.invoiceRaiser.raise({
        lot,
        priced,
        payment: {
          lotId,
          paidByUserId: buyerId,
          buyerLegalEntityId: lot.buyerLegalEntityId,
          sellerLegalEntityId: lot.sellerLegalEntityId,
          platformFee,
          stripePaymentIntentId: null,
          status: reviewDecision.requiresManualReview ? "requires_manual_review" : "pending",
        },
        sellerTerms,
      });
    } catch (err) {
      // Defaulted, re-awarded or moved to another account since it was read above: nothing was
      // stored, and no notice goes to someone who no longer owns the lot.
      if (err instanceof BidInvoiceLotMovedError) {
        this.metrics.record("invoice_raise_lot_moved");
        return { created: false, reason: "lot_moved", lotId };
      }
      if (isOpenPaymentUniqueViolation(err)) {
        const raced = await this.payments.findOpenByLotAndBuyerAccount(lotId, buyerAccountId);
        return {
          created: false,
          reason: "payment_already_exists",
          lotId,
          ...(raced?.id ? { paymentId: raced.id } : {}),
        };
      }
      throw err;
    }

    const created = raised.payment;

    if (reviewDecision.requiresManualReview && reviewDecision.manualReviewReason) {
      await this.domainEventSink.publish({
        aggregateType: "payment",
        aggregateId: created.id,
        eventType: "payment.requires_manual_review",
        payload: {
          paymentId: created.id,
          lotId,
          buyerUserId: buyerId,
          buyerLegalEntityId: lot.buyerLegalEntityId,
          sellerLegalEntityId: lot.sellerLegalEntityId,
          amount,
          currency: "GBP",
          reason: reviewDecision.manualReviewReason,
        },
        actorUserId: buyerId,
        actingLegalEntityId: lot.buyerLegalEntityId,
      });
      return { created: true, paymentId: created.id, lotId };
    }

    await this.lotFulfilmentHooks?.ensureAwaitingPayment(lotId, created.id, null);

    const dueDate = formatPaymentDueDate(raised.invoice.dueAt);
    const recipients = await this.recipients.forInvoice({
      buyerLegalEntityId: lot.buyerLegalEntityId,
      winnerUserId: buyerId,
    });
    for (const recipientId of recipients) {
      await this.notificationOutbox.stageDispatch({
        userId: recipientId,
        payload: notificationRowToPayload(
          this.notificationFactory.createPaymentDue(lot, recipientId, {
            paymentId: created.id,
            amount: created.amount,
            checkoutUrl: null,
            dueDate,
          }),
        ),
        idempotencyKey: paymentDueNoticeKey(created.id, recipientId, buyerId),
      });
    }

    if (options.accounting === "defer") {
      return { created: true, paymentId: created.id, lotId };
    }

    const xeroResult = await ensureXeroInvoiceForPayment(
      this.accounting,
      this.users,
      created.id,
      lot,
      buyerId,
      created.amount,
    );
    if (!xeroResult.ok) {
      this.metrics.record("xero_invoice_deferred");
    }

    return { created: true, paymentId: created.id, lotId };
  }
}
