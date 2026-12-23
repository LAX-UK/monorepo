import {
  type LateMoneyBlock,
  type ReinvoiceRepositoryRefusalCode,
  booksTargetMode,
  checkReinvoice,
  lateMoneyBlockCode,
  reinvoiceRefusalMessage,
} from "@auction/accounting-domain";
import { invoiceDueAt, unappliedRefundStanding } from "@auction/domain";
import type {
  IAccountingSourceSettingReader,
  IBidReinvoiceReader,
  IBidReinvoiceRepository,
  ReinvoiceBooksMode,
  ReinvoiceLateMoney,
  ReinvoiceView,
} from "@auction/persistence/interfaces";
import { REINVOICE_ACCESS, type StaffRoles, type UserRole, userHasAccessTo } from "@auction/types";
import type { ReinvoiceResult, ReinvoiceStatus } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { AuthzError, LotError } from "../../lib/errors.js";
import { captureBlockForPayment } from "../payment/payment-capture-block.js";
import type { IPaymentCaptureGate } from "../payment/payment-eligibility.gate.js";
import { runAfterCapture } from "../payment/run-after-capture.js";
import { ReofferError } from "../reoffer/reoffer-errors.js";
import type {
  IReofferArtworkPlaceGuard,
  IReofferAtgGuard,
  IReofferMoneyPauseGuard,
} from "../reoffer/reoffer-ports.js";
import type { IChargeRefundsReader } from "../stripe/stripe-charge-refunds.js";
import { chargeRefundTotals } from "../stripe/stripe-refund-status.js";

export type BidReinvoiceDeps = {
  reader: IBidReinvoiceReader;
  repository: IBidReinvoiceRepository;
  /** Which Books mode Bid is aimed at: credit notes are counted in that mode only. */
  settings: IAccountingSourceSettingReader;
  atg: IReofferAtgGuard;
  place: IReofferArtworkPlaceGuard;
  moneyPause: IReofferMoneyPauseGuard;
  /** The hold check every capture makes: late money is applied only when it passes. */
  captureGate: IPaymentCaptureGate;
  /**
   * Stripe's refunds for a charge, read before the repository's transaction (Stripe is never
   * called inside it): money that a refund already took back, or is taking back, is not applied.
   */
  chargeRefunds: Pick<IChargeRefundsReader, "listChargeRefunds">;
  now?: () => Date;
};

type Actor = { userId: string; role: UserRole; staffRoles: StaffRoles | undefined };

/** Every refusal is a conflict with how the sale stands now. */
const REFUSAL_STATUS = 409;

/** What someone without the finance access is told: the state, and a done invoice's number. */
function reduced(status: ReinvoiceStatus): ReinvoiceStatus {
  if (status.state === "done") {
    return {
      state: "done",
      canAct: false,
      invoiceId: status.invoiceId,
      newInvoiceId: status.newInvoiceId,
      newInvoiceNumber: status.newInvoiceNumber,
    };
  }
  return { state: status.state, canAct: false, invoiceId: status.invoiceId };
}

type OtherRefusal = {
  code: "sold_on_atg" | "artwork_offered_elsewhere" | "money_paused";
  message: string;
};

/**
 * Raising a new invoice for a sale whose invoice a credit note cancelled (rule 2 of the owner's
 * buyer default rules). The credit note and the credited invoice are never changed: the sale is
 * taken up again for the same buyer, the same lines are copied to a new invoice that follows the
 * credited one, and the books are told of it like any other invoice. A buyer who paid after the
 * default then pays the new invoice, and the money lands on it.
 *
 * Finance only. The route asks for a recent sign-in and an `Idempotency-Key`, so a double submit
 * of the same request answers with the first answer; a second request with a new key is refused as
 * already done, and the unique link on the credited invoice makes a race raise one invoice at most.
 *
 * Only the invoice the lot's latest buyer default cancelled can be followed. When the buyer had
 * already paid after the default (a card or bank transfer kept as unapplied money on the cancelled
 * payment), rule 2 applies that money to the new invoice: its payment is captured from that money
 * in the same transaction, which closes the finance task, and the books and payouts follow from
 * the capture as for any payment. Money the rule does not apply (more than the invoice, a part
 * payment, several payments) is refused with the reason, and stays for a refund.
 */
export class BidReinvoiceService {
  constructor(private readonly deps: BidReinvoiceDeps) {}

  /**
   * Where the action stands for one credited invoice, for the buyer default card. Anyone who can
   * read the lot may ask; only finance gets the whole answer (the buyer's account, the money that
   * arrived, the reason). Everyone else gets the state, `canAct: false`, and for a done one the
   * new invoice's number: nothing else leaves here.
   */
  async status(
    actor: Omit<Actor, "userId">,
    invoiceId: string,
  ): Promise<Result<ReinvoiceStatus, LotError>> {
    const canAct = userHasAccessTo(actor.role, actor.staffRoles, REINVOICE_ACCESS);
    const whole = await this.wholeStatus(invoiceId);
    return whole.map((status) => (canAct ? status : reduced(status)));
  }

  /** The whole answer, as finance sees it: `canAct` is set true; `status` reduces it for others. */
  private async wholeStatus(invoiceId: string): Promise<Result<ReinvoiceStatus, LotError>> {
    const mode = await this.booksMode();
    const view = await this.deps.reader.read(invoiceId, mode);
    if (!view) return err(new LotError("Invoice not found", 404));
    if (view.followedBy) {
      return ok({
        state: "done",
        canAct: true,
        invoiceId,
        newInvoiceId: view.followedBy.invoiceId,
        newInvoiceNumber: view.followedBy.number,
      });
    }
    const decision = checkReinvoice(view.facts);
    if (!decision.ok) {
      const { code, message } = decision.refusal;
      // A followed invoice was answered above; an unreadable amount reads as not credited.
      const shown = code === "bad_amount" || code === "already_followed" ? "not_credited" : code;
      return ok({ state: "not_available", canAct: true, invoiceId, code: shown, reason: message });
    }
    if (!view.latestDefault) {
      return ok({
        state: "not_available",
        canAct: true,
        invoiceId,
        code: "not_latest_default",
        reason: reinvoiceRefusalMessage("not_latest_default"),
      });
    }
    if (view.paymentRefusal) {
      return ok({
        state: "not_available",
        canAct: true,
        invoiceId,
        code: view.paymentRefusal,
        reason: reinvoiceRefusalMessage(view.paymentRefusal),
      });
    }
    if (view.lateMoneyRefusal) {
      return ok({
        state: "not_available",
        canAct: true,
        invoiceId,
        code: view.lateMoneyRefusal.code,
        reason: reinvoiceRefusalMessage(view.lateMoneyRefusal.code, view.lateMoneyRefusal.detail),
      });
    }
    const block = view.lateMoney ? await this.lateMoneyBlock(view.lateMoney.payer) : null;
    if (block) {
      const code = lateMoneyBlockCode(block);
      return ok({
        state: "not_available",
        canAct: true,
        invoiceId,
        code,
        reason: reinvoiceRefusalMessage(code),
      });
    }
    const other = await this.otherRefusal(view.lotId, invoiceId);
    if (other) {
      return ok({
        state: "not_available",
        canAct: true,
        invoiceId,
        code: other.code,
        reason: other.message,
      });
    }
    return ok({
      state: "available",
      canAct: true,
      invoiceId,
      creditedInvoiceNumber: view.creditedInvoiceNumber,
      lotTitle: view.lotTitle,
      buyerAccountName: view.buyerAccountName,
      totalMinor: view.facts.invoice.totalPence,
      lateMoneyMinor: view.lateMoney?.amountPence ?? null,
    });
  }

  async reinvoice(
    actor: Actor,
    invoiceId: string,
    input: { reason: string },
  ): Promise<Result<ReinvoiceResult, LotError | AuthzError>> {
    if (!userHasAccessTo(actor.role, actor.staffRoles, REINVOICE_ACCESS)) {
      return err(
        new AuthzError("You need finance access to raise a new invoice after a credit note.", 403),
      );
    }
    const reason = input.reason.trim();
    if (reason.length === 0) return err(new LotError("Enter a reason", 422));
    const mode = await this.booksMode();

    // The checks that are not about the invoice itself are made first and again by nothing else:
    // the sale is only taken up again for a lot that is still ours to sell.
    const view = await this.deps.reader.read(invoiceId, mode);
    if (!view) return err(new LotError("Invoice not found", 404));
    const other = await this.otherRefusal(view.lotId, invoiceId);
    if (other) return err(new LotError(other.message, REFUSAL_STATUS, other.code));
    // Money the buyer paid that a refund is taking back, or has taken back, is not applied. Read
    // from Stripe here, before the transaction: it also sees a refund whose webhook has not been
    // handled yet, or one handled before the payment that opened the task.
    const refunded = await this.refundOfLateMoney(view);
    if (refunded) {
      return err(new LotError(reinvoiceRefusalMessage(refunded), REFUSAL_STATUS, refunded));
    }

    const raisedAt = (this.deps.now ?? (() => new Date()))();
    const outcome = await this.deps.repository.reinvoice({
      creditedInvoiceId: invoiceId,
      actorUserId: actor.userId,
      reason,
      booksMode: mode,
      raisedAt,
      dueAt: invoiceDueAt(raisedAt),
      // Asked by the repository under its locks, and only when late money is to be applied.
      lateMoneyBlock: (payer) => this.lateMoneyBlock(payer),
    });
    switch (outcome.kind) {
      case "not_found":
        return err(new LotError("Invoice not found", 404));
      case "refused":
        return err(
          new LotError(
            reinvoiceRefusalMessage(outcome.code, outcome.detail),
            REFUSAL_STATUS,
            outcome.code,
          ),
        );
      default:
        // Late money was captured in the transaction; its receipt and follow-ups run now it has
        // committed, and a failure of them is reported, never undoing the invoice.
        await runAfterCapture(outcome.afterCommit, { paymentId: outcome.paymentId }, undefined);
        return ok({
          newInvoiceId: outcome.newInvoiceId,
          lotId: outcome.lotId,
          totalMinor: outcome.totalPence,
          paid: outcome.afterCommit !== undefined,
        });
    }
  }

  /**
   * Whether the payer's money must not be captured now: `hold` for an AML hold or sanctions
   * block, `account` for a closed, under-review or unverified account.
   */
  private async lateMoneyBlock(payer: ReinvoiceLateMoney["payer"]): Promise<LateMoneyBlock | null> {
    const block = await captureBlockForPayment(this.deps.captureGate, {
      buyerLegalEntityId: payer.buyerLegalEntityId,
      paidByUserId: payer.buyerId,
      buyerId: payer.buyerId,
    });
    if (block === null) return null;
    return block.kind === "held" && block.reason === "aml_hold" ? "hold" : "account";
  }

  /** The refusal for late money that Stripe shows refunded or being refunded, or null. */
  private async refundOfLateMoney(
    view: ReinvoiceView,
  ): Promise<ReinvoiceRepositoryRefusalCode | null> {
    const late = view.lateMoney;
    if (!late?.stripeChargeId) return null;
    const totals = chargeRefundTotals(
      await this.deps.chargeRefunds.listChargeRefunds(late.stripeChargeId),
    );
    const standing = unappliedRefundStanding(
      { refundedPence: totals.countedPence, unsettledPence: totals.unsettledPence },
      late.amountPence,
    );
    switch (standing) {
      case "pending":
        return "late_money_refund_pending";
      case "part":
        return "late_money_part_refunded";
      case "whole":
        return "late_money_refunded";
      default:
        return null;
    }
  }

  private async booksMode(): Promise<ReinvoiceBooksMode | null> {
    const config = await this.deps.settings.read();
    return config.ok ? booksTargetMode(config.value.bid) : null;
  }

  /** Whether the lot's artwork may be sold to this buyer again: ATG, the register, the money pause. */
  private async otherRefusal(lotId: string, invoiceId: string): Promise<OtherRefusal | null> {
    if (await this.deps.atg.soldOnAtg(lotId)) {
      return { code: "sold_on_atg", message: "This lot was sold elsewhere." };
    }
    const place = await this.deps.place.check(lotId);
    if (!place.ok) return { code: "artwork_offered_elsewhere", message: place.message };
    try {
      await this.deps.moneyPause.assertNotPaused("reinvoice", { lotId, invoiceId });
    } catch (error) {
      if (error instanceof ReofferError && error.code === "money_paused") {
        return { code: "money_paused", message: error.message };
      }
      throw error;
    }
    return null;
  }
}
