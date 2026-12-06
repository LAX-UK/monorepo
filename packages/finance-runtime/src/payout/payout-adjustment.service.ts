import type { Database } from "@auction/db";
import {
  minorUnitsToMoneyString,
  parseMoneyToMinorUnits,
  payoutTotals,
  sellerRefundCharge,
  sellerRefundGiveBack,
} from "@auction/domain";
import type { IPayoutRepository, ITransactionRunner } from "@auction/persistence/interfaces";
import type { PayoutLineKind } from "@auction/types";
import type { IPayoutAdjustmentPort } from "../payout-adjustment-port.js";
import { payoutRepoForTx as defaultPayoutRepoForTx } from "./payout-helpers.js";
import { addOrAggregateLine, resolveOpenPayout } from "./payout-open.js";

const DEFAULT_CURRENCY = "GBP";

/** Why a line is held with its sale: the lot's sale waits for the seller's next payout. */
const HELD_WITH_SALE_REASON = "Held with the lot's sale, which waits for the next payout";

/** Why a line is held: the seller's payout was being paid, so it takes no line. */
const HELD_WHILE_FROZEN_REASON = "Added while the seller's payout was being paid";

export type PayoutRepoForTx = (rootRepo: IPayoutRepository, tx: Database) => IPayoutRepository;

export type AddPaymentPayoutLineInput = {
  legalEntityId: string;
  paymentId: string;
  /**
   * The line's amount (negative for money taken back). For a refund, the buyer's refund: what the
   * seller is charged for it is worked out here, from what they received for the sale.
   */
  amount: string;
  kind: PayoutLineKind;
  sourceEventId?: string | null;
  note: string | null;
  tx?: Database;
};

/** A buyer refund that failed, to be given back to the seller it was charged to. */
export type GiveBackFailedRefundInput = {
  legalEntityId: string;
  paymentId: string;
  /** The failed buyer refund being taken back, in pence (a positive figure). */
  buyerRefundPence: number;
  sourceEventId: string;
  note: string;
  tx?: Database;
};

/** A line as it goes on the seller's ledger. */
type LedgerLine = { amount: string; buyerRefundPence: number | null };

export class PayoutAdjustmentService implements IPayoutAdjustmentPort {
  constructor(
    private readonly transactionRunner: ITransactionRunner,
    private readonly repo: IPayoutRepository,
    private readonly resolveRepoForTx: PayoutRepoForTx = defaultPayoutRepoForTx,
  ) {}

  async addPaymentLineToOpenPayoutOrCreateClawback(input: {
    legalEntityId: string;
    paymentId: string;
    amount: string;
    kind: "refund";
    sourceEventId: string;
    note: string;
    tx: unknown;
  }): Promise<void> {
    const payload: AddPaymentPayoutLineInput = {
      legalEntityId: input.legalEntityId,
      paymentId: input.paymentId,
      amount: input.amount,
      kind: input.kind,
      sourceEventId: input.sourceEventId,
      note: input.note,
    };
    if (input.tx != null) {
      payload.tx = input.tx as Database;
    }
    await this.addPaymentLineToOpenPayoutOrCreateClawbackFull(payload);
  }

  async addPaymentLineToOpenPayoutOrCreateClawbackFull(
    input: AddPaymentPayoutLineInput,
  ): Promise<void> {
    await this.inTransaction(input.tx, async (r) => {
      const ledger = await this.ledgerLine(r, input);
      if (ledger) await this.postLine(r, input, ledger);
    });
  }

  /**
   * Gives the seller back what a buyer refund that failed had them charged. Charging is cumulative,
   * so the failed refund lowers the buyer refund the seller's lines answer for, and one refund line
   * gives back the difference between what was charged and the target for what still stands (see
   * `sellerRefundGiveBack`). The line keeps the buyer refund it reverses as a negative figure, so
   * every sum over the lines cancels the charge it reverses; it is written even when nothing comes
   * back. It goes on the open payout or a new one exactly as a charge does, under the same locks:
   * call it under the payment's lock, as every refund path holds it. Returns what was given back,
   * in pence: the line's amount, or 0 when nothing was written.
   */
  async giveBackFailedRefund(input: GiveBackFailedRefundInput): Promise<{ sellerPence: number }> {
    return this.inTransaction(input.tx, async (r) => {
      const giveBack = sellerRefundGiveBack({
        facts: await r.findSellerClawbackFacts(input.paymentId),
        reversedBuyerRefundPence: input.buyerRefundPence,
      });
      if (!giveBack) return { sellerPence: 0 };
      // The charge is zero or below: what comes back is its size.
      const sellerPence = Math.abs(giveBack.chargePence);
      const posted = await this.postLine(
        r,
        { ...input, kind: "refund" },
        {
          amount: minorUnitsToMoneyString(BigInt(sellerPence)),
          buyerRefundPence: giveBack.buyerRefundPence,
        },
      );
      return { sellerPence: posted ? sellerPence : 0 };
    });
  }

  /**
   * Holds the open payouts of every seller a transaction is about to move, in one global order
   * (legal entity id, then payout id), before it changes any. Call it from a transaction that
   * moves payouts for several sellers (a group refund, a dispute over a group charge), after it
   * holds the payments. Without it, two such transactions over the same sellers can each hold one
   * seller's payout and wait for the other's. A transaction for one seller needs nothing up front:
   * `postLine` takes that seller's payout. The later `postLine` calls take the same rows again,
   * which is a no-op for a transaction that holds them.
   */
  async lockOpenPayoutsForSellers(input: {
    legalEntityIds: readonly string[];
    tx: Database;
  }): Promise<void> {
    const sellers = [...new Set(input.legalEntityIds)];
    if (sellers.length < 2) return;
    await this.resolveRepoForTx(this.repo, input.tx).lockOpenPayoutsForEntities(sellers);
  }

  private async inTransaction<T>(
    tx: Database | undefined,
    work: (r: IPayoutRepository) => Promise<T>,
  ): Promise<T> {
    if (tx) return work(this.resolveRepoForTx(this.repo, tx));
    return this.transactionRunner.runInTransaction((inner) =>
      work(this.resolveRepoForTx(this.repo, inner)),
    );
  }

  /**
   * Puts a line on the seller's open payout, added to the payment's line of the same kind there
   * (refunds and disputes), or on a new payout when none is open. Returns false when the event's
   * line is already on the open payout.
   */
  private async postLine(
    r: IPayoutRepository,
    input: Pick<
      AddPaymentPayoutLineInput,
      "legalEntityId" | "paymentId" | "kind" | "sourceEventId" | "note"
    >,
    ledger: LedgerLine,
  ): Promise<boolean> {
    // The payment before the payout: see `lockOpenPayout`.
    await r.lockPayment(input.paymentId);
    // Then the slot, so this and a payout run never both open a payout for the seller.
    await r.lockOpenPayoutSlot(input.legalEntityId);
    // A lot's sale held for the seller's next payout takes its refund and dispute lines with it: they
    // net with it, and the payout they would land on does not hold the sale.
    if (await r.hasHeldSaleLine(input.legalEntityId, input.paymentId)) {
      if (input.sourceEventId && (await r.lineExistsForSourceEvent(input.sourceEventId))) {
        return false;
      }
      return await r.holdLine({
        legalEntityId: input.legalEntityId,
        paymentId: input.paymentId,
        amount: ledger.amount,
        kind: input.kind,
        note: input.note,
        sourceEventId: input.sourceEventId ?? null,
        buyerRefundPence: ledger.buyerRefundPence,
        cause: input.kind === "refund" ? "refund" : "dispute",
        reason: HELD_WITH_SALE_REASON,
      });
    }
    const position = await this.lockOpenPayout(r, input.legalEntityId);

    // Several scheduled payouts (left from before one open payout per seller, until they are
    // combined): the line goes on the newest that takes lines, as it always did, and is held when
    // every one of them is frozen.
    const openPayout =
      position.state === "open"
        ? position.payout
        : position.state === "needs_combining"
          ? [...position.payouts].reverse().find((p) => position.takingLines.includes(p.id))
          : null;
    if (openPayout) {
      if (input.sourceEventId && (await r.lineExistsForSourceEvent(input.sourceEventId))) {
        return false;
      }
      await this.addLineTo(r, openPayout.id, input, ledger);
      return true;
    }

    // A payout is scheduled but takes no line (frozen): the line is held for the seller's next
    // payout, never lost and never put on a payout whose amount was already read.
    if (position.state === "frozen" || position.state === "needs_combining") {
      if (input.sourceEventId && (await r.lineExistsForSourceEvent(input.sourceEventId))) {
        return false;
      }
      return await r.holdLine({
        legalEntityId: input.legalEntityId,
        paymentId: input.paymentId,
        amount: ledger.amount,
        kind: input.kind,
        note: input.note,
        sourceEventId: input.sourceEventId ?? null,
        buyerRefundPence: ledger.buyerRefundPence,
        cause: input.kind === "refund" ? "refund" : "dispute",
        reason: HELD_WHILE_FROZEN_REASON,
      });
    }

    if (input.sourceEventId && (await r.lineExistsForSourceEvent(input.sourceEventId))) {
      return false;
    }
    // No open payout: open one. What was held for this seller joins it first, so a line that
    // already holds this payment and kind (held while the last payout was being paid) is added
    // to, as it is on an open payout, and never met by a second one.
    const now = new Date();
    const created = await r.create({
      legalEntityId: input.legalEntityId,
      periodStart: new Date(now.getTime() - 1),
      periodEnd: now,
      grossAmount: "0.00",
      platformFee: "0.00",
      stripeFee: "0.00",
      netAmount: "0.00",
      currency: DEFAULT_CURRENCY,
    });
    await r.joinHeldLinesToPayout(input.legalEntityId, created.id);
    await this.addLineTo(r, created.id, input, ledger);
    return true;
  }

  /**
   * Puts a line on a payout that takes lines: added to the payment's line of the same kind there
   * (refunds and disputes, one line per payment and kind), or as a line of its own. The payout's
   * figures are then worked again from its lines.
   */
  private async addLineTo(
    r: IPayoutRepository,
    payoutId: string,
    input: Pick<
      AddPaymentPayoutLineInput,
      "legalEntityId" | "paymentId" | "kind" | "sourceEventId" | "note"
    >,
    ledger: LedgerLine,
  ): Promise<void> {
    await addOrAggregateLine(r, payoutId, {
      paymentId: input.paymentId,
      kind: input.kind,
      amount: ledger.amount,
      note: input.note,
      sourceEventId: input.sourceEventId ?? null,
      buyerRefundPence: ledger.buyerRefundPence,
    });
    await this.recalculateTotalsFromLines(r, payoutId);
  }

  /**
   * The seller's open payout, its row locked (`FOR UPDATE`) and seen still open under the lock
   * (`payoutTakesLines`), or `null` when none is open. The transfer step holds the same row lock
   * from reading the amount until the payout has left `scheduled`, so a line either lands before
   * the amount is read (and is sent with it) or finds the payout gone and goes on a new one.
   *
   * Lock order: settlement advisory lock, then payments (in id order when there are several), then
   * each seller's payout slot, then the payout rows (in legal entity id, then payout id order when
   * there are several sellers: see `lockOpenPayoutsForSellers`, which takes the slots first, in the
   * same order). `postLine` takes the line's payment just before the slot, so the order holds for
   * every caller: refund paths already hold it (re-entrant), and dispute paths, which lock the
   * dispute case and not the payment, take it here rather than waiting for it on the line's foreign
   * key while holding the payout.
   */
  private async lockOpenPayout(r: IPayoutRepository, legalEntityId: string) {
    // The one position every path reads, its rows locked: open takes the line; frozen (a transfer's
    // outcome unknown, or an approval to pay outside Stripe in force) holds it.
    return await resolveOpenPayout(r, legalEntityId);
  }

  /**
   * What the line puts on the seller's ledger, or `null` when it puts nothing. A buyer's refund is
   * charged to the seller only as their share of what they received for the sale (nothing before
   * the sale is paid out); every other line goes on as given. A refund after payout whose share
   * comes to nothing still goes on, at £0.00 with the buyer refund it answered for, so the refund
   * is not taken as new (and announced again) by a later event for the same payment. A refund line
   * here takes money back: a failed refund is given back by `giveBackFailedRefund`, which knows what
   * the seller was charged for it.
   */
  private async ledgerLine(
    r: IPayoutRepository,
    input: AddPaymentPayoutLineInput,
  ): Promise<LedgerLine | null> {
    if (input.kind !== "refund") return { amount: input.amount, buyerRefundPence: null };
    const buyerRefundPence = Number(-parseMoneyToMinorUnits(input.amount));
    if (buyerRefundPence < 0) {
      throw new RangeError(
        "A refund line charges a buyer refund; a failed refund is given back by giveBackFailedRefund",
      );
    }
    const charge = sellerRefundCharge({
      facts: await r.findSellerClawbackFacts(input.paymentId),
      buyerRefundPence,
    });
    if (!charge) return null;
    return {
      amount: minorUnitsToMoneyString(BigInt(-charge.chargePence)),
      buyerRefundPence: charge.buyerRefundPence,
    };
  }

  async recalculateTotalsFromLines(repo: IPayoutRepository, payoutId: string): Promise<void> {
    const payout = await repo.findById(payoutId);
    if (!payout) return;
    const lines = await repo.listLines(payoutId);
    // The stored totals are what is transferred, so they are always the lines added up.
    const totals = payoutTotals(lines, payout.stripeFee);
    await repo.updateTotals(payoutId, {
      grossAmount: totals.gross,
      platformFee: totals.platformFee,
      netAmount: totals.net,
    });
  }
}
