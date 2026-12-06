import type { Database } from "@auction/db";
import {
  type ListedReversal,
  type MoneyReceivedRefusal,
  type RecoveryRefusal,
  minorUnitsToMoneyString,
  moneyReceivedRefusal,
  parseMoneyToMinorUnits,
  payoutReversalState,
  planReversals,
  recoveryRefusal,
} from "@auction/domain";
import type {
  IPayoutRecoveryRepository,
  IPayoutRepository,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { Payout } from "@auction/types";
import type { IDomainEventSinkPort } from "../domain-event-sink-port.js";
import { placeCreditLine } from "./payout-credit-line.js";
import { type OpenPayoutLookup, resolveOpenPayout } from "./payout-open.js";

/**
 * Money a seller owes back, and how it comes back.
 *
 * What the seller owes sits as a negative balance on their one open payout. It is cleared by
 * credit lines on that payout (kind `reversal`, positive): one for each Stripe reversal of a
 * transfer, keyed by Stripe's reversal ID, and one for each receipt of money staff record. Each is
 * put on the ledger once however often it is reported.
 *
 * A reversal of part of a transfer leaves the payout paid; the payout becomes `reversed` only when
 * every one of its transfers is reversed in full. Write-off is not here.
 *
 * Lock order, as everywhere: the seller's payout slot, then the payout rows (the open payout, then
 * the paid payout), then the transfer's money movement. No path here takes the slot while holding
 * a payout row, and none takes a payment.
 */
export type PayoutRecoveryDeps = {
  transactionRunner: ITransactionRunner | null;
  domainEventSink: IDomainEventSinkPort | null;
  payoutRepoForTx: (tx: Database) => IPayoutRepository;
  recoveryRepoForTx: (tx: Database) => IPayoutRecoveryRepository;
};

export class TransferReversalError extends Error {
  constructor(
    readonly code: "invalid_amount" | "over_reversed",
    readonly reversalId: string | undefined,
  ) {
    super(`transfer_reversal_${code}${reversalId ? `:${reversalId}` : ""}`);
    this.name = "TransferReversalError";
  }
}

export type RecordTransferReversalsInput = {
  stripeTransferId: string;
  /** The payout Stripe's transfer metadata names, to find a transfer paid before disbursements. */
  payoutId?: string | undefined;
  /** The transfer's amount in pence, from Stripe. */
  transferAmountMinor: number;
  /** Every reversal Stripe lists for the transfer. */
  reversals: readonly ListedReversal[];
  /** The event that reported them; absent when staff asked Stripe for the reversal. */
  stripeEventId?: string | null | undefined;
  /** The staff member who asked Stripe for the reversal. */
  requestedByUserId?: string | null | undefined;
};

export type RecordedReversals =
  | { state: "unknown_transfer" }
  | {
      state: "recorded";
      /** The reversals that were new. Empty for a repeat. */
      recorded: ListedReversal[];
      /** The payout the transfer belongs to, as it stands after. */
      payout: Payout;
      /** The payout became `reversed` now: every transfer is fully reversed. */
      becameReversed: boolean;
    };

export type MoneyReceivedInput = {
  legalEntityId: string;
  amountMinor: number;
  /** The London day the money arrived, YYYY-MM-DD. */
  receivedOn: string;
  /** The London day it is today, YYYY-MM-DD. */
  today: string;
  method: "bank_transfer" | "cheque" | "other";
  methodOther: string | null;
  reference: string;
  note: string | null;
  actorUserId: string;
};

export type RecoveryRefusalResult =
  | RecoveryRefusal
  | MoneyReceivedRefusal
  | { code: "payout_being_paid"; message: string }
  | { code: "needs_combining"; message: string }
  | { code: "already_recorded"; message: string }
  | { code: "transfer_not_found"; message: string }
  | { code: "reversal_not_possible"; message: string };

export type MoneyReceivedResult =
  | { ok: true; recoveryId: string; payout: Payout }
  | { ok: false; refusal: RecoveryRefusalResult };

/** The Stripe call that reverses part of a transfer. Its idempotency key makes a repeat safe. */
export interface ITransferReversalGateway {
  createReversal(input: {
    stripeTransferId: string;
    amountMinor: number;
    idempotencyKey: string;
    metadata: Record<string, string>;
  }): Promise<ListedReversal>;
}

export type RequestTransferReversalInput = {
  stripeTransferId: string;
  amountMinor: number;
  actorUserId: string;
};

export type RequestTransferReversalResult =
  | { ok: true; reversal: ListedReversal; payout: Payout }
  | { ok: false; refusal: RecoveryRefusalResult };

const beingPaid = {
  code: "payout_being_paid",
  message: "This seller's payout is being paid. Try again once it has been sent.",
} as const;
const needsCombining = {
  code: "needs_combining",
  message: "This seller has more than one open payout. They are combined first.",
} as const;

/** What the seller owes on their open payout, in pence; zero or less when they owe nothing. */
function owedMinor(position: OpenPayoutLookup): number {
  if (position.state !== "open") return 0;
  return -Number(parseMoneyToMinorUnits(position.payout.netAmount));
}

export class PayoutRecoveryService {
  constructor(private readonly deps: PayoutRecoveryDeps) {}

  private runner(): ITransactionRunner {
    if (!this.deps.transactionRunner) throw new Error("payout_transactions_not_configured");
    return this.deps.transactionRunner;
  }

  /**
   * Records the reversals Stripe lists for a transfer: each new one once, in any order, however
   * often reported. Every new reversal is a credit line on the seller's ledger and is added to what
   * the transfer has had taken back.
   */
  async recordTransferReversals(input: RecordTransferReversalsInput): Promise<RecordedReversals> {
    return await this.runner().runInTransaction(async (tx) => {
      const r = this.deps.payoutRepoForTx(tx);
      const records = this.deps.recoveryRepoForTx(tx);
      // Read without a lock first: nothing is locked, and nothing written, before the seller's slot.
      const known = await records.findTransferDisbursement(input.stripeTransferId);
      const named = known
        ? null
        : input.payoutId
          ? await r.findById(input.payoutId)
          : await r.findByStripeTransferId(input.stripeTransferId);
      if (!known && (!named || named.stripeTransferId !== input.stripeTransferId)) {
        return { state: "unknown_transfer" } as const;
      }
      const sellerId = known?.legalEntityId ?? named?.legalEntityId;
      const payoutId = known?.payoutId ?? named?.id;
      if (!sellerId || !payoutId) return { state: "unknown_transfer" } as const;
      // The slot, then the payout rows (open payout, then the paid one), then the transfer.
      await r.lockOpenPayoutSlot(sellerId);
      await resolveOpenPayout(r, sellerId);
      const paid = await r.findByIdForUpdate(payoutId);
      if (!paid) return { state: "unknown_transfer" } as const;
      let transferId = known?.id;
      if (!transferId) {
        // Reversed whole by the earlier behaviour, which recorded it on the payout itself.
        if (paid.status === "reversed") return { state: "unknown_transfer" } as const;
        // A payout paid before transfers were recorded one by one: its one transfer is recorded now,
        // under the locks.
        await records.ensureLegacyTransferDisbursement({
          payoutId,
          stripeTransferId: input.stripeTransferId,
          amountMinor: input.transferAmountMinor,
        });
        transferId = (await records.findTransferDisbursement(input.stripeTransferId))?.id;
      }
      const transfer = transferId ? await records.lockTransferDisbursement(transferId) : null;
      if (!transfer) return { state: "unknown_transfer" } as const;

      const plan = planReversals({
        transferMinor: transfer.amountMinor,
        reversedMinor: transfer.reversedMinor,
        listed: input.reversals,
        recordedIds: await records.findRecordedReversalIds(input.reversals.map((x) => x.id)),
      });
      if (!plan.ok) throw new TransferReversalError(plan.code, plan.reversalId);

      const recorded: ListedReversal[] = [];
      for (const reversal of plan.fresh) {
        const inserted = await records.recordReversal({
          disbursementId: transfer.id,
          stripeReversalId: reversal.id,
          amountMinor: reversal.amountMinor,
          stripeEventId: input.stripeEventId ?? null,
          requestedByUserId: input.requestedByUserId ?? null,
        });
        if (!inserted) continue;
        recorded.push(reversal);
        // Read again for each: the first credit on a seller with no open payout opens one.
        await placeCreditLine(r, records, await resolveOpenPayout(r, sellerId), {
          legalEntityId: sellerId,
          amount: minorUnitsToMoneyString(BigInt(reversal.amountMinor)),
          note: `Stripe took back part of a transfer: ${input.stripeTransferId}`,
          sourceEventId: reversal.id,
          createdByUserId: input.requestedByUserId ?? null,
        });
      }
      if (recorded.length === 0)
        return { state: "recorded", recorded, payout: paid, becameReversed: false } as const;

      const addedMinor = recorded.reduce((sum, reversal) => sum + reversal.amountMinor, 0);
      await records.addReversedAmount(transfer.id, addedMinor);
      const state = payoutReversalState(await records.listTransferFactsOfPayout(paid.id));
      let payout = paid;
      let becameReversed = false;
      if (state.state === "full" && (paid.status === "paid" || paid.status === "in_transit")) {
        const reversed = await r.updateStatusIfCurrent(paid.id, paid.status, {
          status: "reversed",
        });
        if (reversed) {
          payout = reversed;
          becameReversed = true;
        }
      }
      const sink = this.deps.domainEventSink?.withTx(tx);
      for (const reversal of recorded) {
        await sink?.publish({
          aggregateType: "payout",
          aggregateId: paid.id,
          eventType: "payout.disbursement_reversed",
          payload: {
            legalEntityId: sellerId,
            disbursementId: transfer.id,
            stripeTransferId: input.stripeTransferId,
            stripeReversalId: reversal.id,
            amountMinor: reversal.amountMinor,
            reversedMinor: state.reversedMinor,
            remainingMinor: state.remainingMinor,
            payoutStatus: payout.status,
            stripeEventId: input.stripeEventId ?? null,
          },
          actorUserId: input.requestedByUserId ?? null,
          actingLegalEntityId: sellerId,
        });
      }
      return { state: "recorded", recorded, payout, becameReversed } as const;
    });
  }

  /**
   * Records money a seller paid back by other means. It must be no more than they owe, and each
   * reference is recorded once per seller; the amount clears what they owe on their open payout.
   */
  async recordMoneyReceived(input: MoneyReceivedInput): Promise<MoneyReceivedResult> {
    const invalid = moneyReceivedRefusal({
      method: input.method,
      methodOther: input.methodOther,
      reference: input.reference,
      receivedOn: input.receivedOn,
      today: input.today,
      note: input.note,
    });
    if (invalid) return { ok: false, refusal: invalid };
    return await this.runner().runInTransaction(async (tx) => {
      const r = this.deps.payoutRepoForTx(tx);
      const records = this.deps.recoveryRepoForTx(tx);
      await r.lockOpenPayoutSlot(input.legalEntityId);
      const position = await resolveOpenPayout(r, input.legalEntityId);
      if (position.state === "frozen") return { ok: false, refusal: beingPaid } as const;
      if (position.state === "needs_combining") {
        return { ok: false, refusal: needsCombining } as const;
      }
      const refusal = recoveryRefusal({
        owedMinor: owedMinor(position),
        amountMinor: input.amountMinor,
      });
      if (refusal || position.state !== "open") {
        return {
          ok: false,
          refusal: refusal ?? {
            code: "nothing_owed",
            message: "This seller does not owe any money.",
          },
        } as const;
      }
      const reference = input.reference.trim();
      const recoveryId = await records.recordRecovery({
        legalEntityId: input.legalEntityId,
        payoutId: position.payout.id,
        amountMinor: input.amountMinor,
        receivedOn: input.receivedOn,
        method: input.method,
        methodOther: input.method === "other" ? (input.methodOther?.trim() ?? null) : null,
        reference,
        note: input.note?.trim() || null,
        recordedByUserId: input.actorUserId,
      });
      if (!recoveryId) {
        return {
          ok: false,
          refusal: {
            code: "already_recorded",
            message: "Money received under this reference is already recorded.",
          },
        } as const;
      }
      const placed = await placeCreditLine(r, records, position, {
        legalEntityId: input.legalEntityId,
        amount: minorUnitsToMoneyString(BigInt(input.amountMinor)),
        note: `Money received from the seller: ${reference}`,
        sourceEventId: `recovery:${recoveryId}`,
        createdByUserId: input.actorUserId,
      });
      if (placed.placed === "already_recorded") throw new Error("payout_recovery_line_exists");
      const payout = await r.findById(position.payout.id);
      if (!payout) throw new Error("payout_not_found");
      await this.deps.domainEventSink?.withTx(tx).publish({
        aggregateType: "payout",
        aggregateId: payout.id,
        eventType: "payout.recovery_recorded",
        payload: {
          legalEntityId: input.legalEntityId,
          recoveryId,
          via: "money_received",
          amountMinor: input.amountMinor,
          method: input.method,
          receivedOn: input.receivedOn,
          owedBeforeMinor: owedMinor(position),
          netAfter: payout.netAmount,
        },
        actorUserId: input.actorUserId,
        actingLegalEntityId: input.legalEntityId,
      });
      return { ok: true, recoveryId, payout } as const;
    });
  }

  /**
   * Takes part of a paid transfer back from the seller through Stripe, to clear what they owe. The
   * amount is no more than they owe and no more than the transfer has left. Stripe is asked outside
   * any transaction, with a key that repeats safely; the reversal is then recorded exactly as the
   * webhook records it, so whichever arrives second adds nothing.
   */
  async requestTransferReversal(
    gateway: ITransferReversalGateway,
    input: RequestTransferReversalInput,
  ): Promise<RequestTransferReversalResult> {
    const plan = await this.runner().runInTransaction(async (tx) => {
      const r = this.deps.payoutRepoForTx(tx);
      const records = this.deps.recoveryRepoForTx(tx);
      const found = await records.findTransferDisbursement(input.stripeTransferId);
      if (!found) {
        return {
          ok: false,
          refusal: {
            code: "transfer_not_found",
            message: "That transfer is not one of this seller's payments.",
          },
        } as const;
      }
      await r.lockOpenPayoutSlot(found.legalEntityId);
      const position = await resolveOpenPayout(r, found.legalEntityId);
      if (position.state === "frozen") return { ok: false, refusal: beingPaid } as const;
      if (position.state === "needs_combining") {
        return { ok: false, refusal: needsCombining } as const;
      }
      const transfer = await records.lockTransferDisbursement(found.id);
      if (!transfer)
        return {
          ok: false,
          refusal: {
            code: "transfer_not_found",
            message: "That transfer is not one of this seller's payments.",
          },
        } as const;
      const refusal = recoveryRefusal({
        owedMinor: owedMinor(position),
        amountMinor: input.amountMinor,
        transferLeftMinor: transfer.amountMinor - transfer.reversedMinor,
      });
      if (refusal) return { ok: false, refusal } as const;
      return {
        ok: true,
        transfer,
        // The same request repeats the same key, so Stripe makes one reversal however often asked.
        idempotencyKey: `payout:${transfer.payoutId}:reversal:${transfer.id}:${transfer.reversedMinor}:${input.amountMinor}`,
      } as const;
    });
    if (!plan.ok) return plan;
    const reversal = await gateway.createReversal({
      stripeTransferId: input.stripeTransferId,
      amountMinor: input.amountMinor,
      idempotencyKey: plan.idempotencyKey,
      metadata: { payoutId: plan.transfer.payoutId, disbursementId: plan.transfer.id },
    });
    const recorded = await this.recordTransferReversals({
      stripeTransferId: input.stripeTransferId,
      transferAmountMinor: plan.transfer.amountMinor,
      reversals: [reversal],
      requestedByUserId: input.actorUserId,
    });
    if (recorded.state === "unknown_transfer") {
      return {
        ok: false,
        refusal: {
          code: "reversal_not_possible",
          message: "Stripe reversed the transfer but it could not be recorded. Check the payout.",
        },
      };
    }
    return { ok: true, reversal, payout: recorded.payout };
  }
}
