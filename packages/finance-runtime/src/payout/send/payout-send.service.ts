import type { Database } from "@auction/db";
import {
  type PlanRefusalCode,
  type PlannedTransfer,
  type TransferPlan,
  evaluateStripePay,
  extraTransferKey,
  judgeUnresolvedTransfer,
  lineTransferKey,
  minorOfAmount,
  planTransfers,
  settleSendOutcome,
  transferFailureReason,
} from "@auction/domain";
import type {
  IConnectTransferRepository,
  IPayoutRepository,
  IPayoutSendRepository,
  ITransactionRunner,
  SendDisbursement,
  SettleDisbursementPatch,
} from "@auction/persistence/interfaces";
import type { Payout } from "@auction/types";
import type { Logger } from "pino";
import type Stripe from "stripe";
import StripeSdk from "stripe";
import type { IDomainEventSinkPort } from "../../domain-event-sink-port.js";
import { type IMoneyPathMetrics, noMoneyPathMetrics } from "../../money-path-metrics.js";
import { connectReadyFromCachedEntity } from "../../stripe/connect-shared.js";
import type { IStripeClientFactory } from "../../stripe/stripe-client-factory.js";
import { announceBillDue } from "../payout-bill-due.js";
import { recomputePayoutTotals } from "../payout-open.js";
import type { IConnectAccountReadinessSync } from "../types.js";
import {
  EXTRA_TARGET,
  type SendContext,
  chargesToCheck,
  hasLegacyTransfer,
  liveAmounts,
  liveTransfers,
  otherLinesOf,
  refusedThisRound,
  salesOf,
  targetOf,
} from "./payout-send-context.js";
import { settlePaidIfConfirmed } from "./payout-send-paid.js";
import {
  type StripeRetry,
  lookUpUnknownTransfer,
  runTransferStep,
} from "./payout-transfer-step.js";

export type PayoutSendDeps = {
  log: Logger;
  runner: ITransactionRunner;
  payoutRepo: IPayoutRepository;
  payoutRepoForTx: (tx: Database) => IPayoutRepository;
  sendRepo: IPayoutSendRepository;
  sendRepoForTx: (tx: Database) => IPayoutSendRepository;
  connectRepo: IConnectTransferRepository;
  accountSync: IConnectAccountReadinessSync;
  stripeFactory: IStripeClientFactory;
  events: IDomainEventSinkPort;
  metrics?: IMoneyPathMetrics;
  /** How a dropped Stripe request is tried again; the default waits and repeats with the same key. */
  retry?: StripeRetry;
};

export type SendRefusalReason =
  | "stripe_not_configured"
  | "payout_not_found"
  | "payout_state_changed"
  | "figures_changed"
  | "no_connect_account"
  | "connect_not_ready"
  | "dispute_awaiting_allocation"
  | "paid_outside_stripe"
  | "legacy_transfer"
  | "stripe_unreachable"
  | "nothing_to_send"
  | "totals_differ"
  | "guard_refused"
  | PlanRefusalCode;

export type SendRequestResult =
  | { ok: true; payout: Payout; transfers: number; extraMinor: number }
  | { ok: false; reason: SendRefusalReason; message: string };

export type SendRequest = {
  payoutId: string;
  /** The person who pressed pay; `null` for the system (a retry by the sweeper). */
  actorUserId: string | null;
  /** The net the person saw; the send is refused when it is anything else. */
  expectedNetAmount?: string | undefined;
  /** Sending what is left of a payout that failed part-way. */
  retry: boolean;
  note?: string | undefined;
};

/**
 * Where a send stands once `execute` has gone as far as it can:
 * - `settled`: the payout reached `in_transit`, `failed` (or `paid` when Stripe had already
 *   confirmed every transfer);
 * - `waiting`: a transfer is pending or its outcome is unknown, or Stripe could not be reached;
 *   the payout stays `sending` until a later pass or Stripe's event settles it;
 * - `not_sending`: the payout is not in `sending` (another pass already finished it).
 */
export type SendExecution =
  | { state: "settled"; payout: Payout; message: string }
  | { state: "waiting"; reason: string }
  | { state: "not_sending" };

const STATE_CHANGED =
  "This payout was sent or changed while you were looking. Refresh and check it.";
const FIGURES_CHANGED =
  "The figures changed while you were looking. Check the new total and pay again.";
const NO_ACCOUNT = "This seller has no Stripe account to send money to.";
const NOT_READY =
  "The seller's Stripe set-up isn't finished, so they can't receive a transfer yet.";
const UNREACHABLE = "Stripe didn't answer; nothing was sent. Try again.";

/** What asking Stripe again about one unknown transfer changed. */
export type ReconcileResult = {
  change: "adopted" | "expired" | "unchanged";
  /** A person should be told: it has been unresolved too long, or cannot be looked up. */
  alert: boolean;
  payoutId: string | null;
};

class ChargeLookupFailed extends Error {}

/**
 * Pays a payout through Stripe as one transfer per sale line, each funded by that sale's own
 * charge, plus at most one for approved extra payments.
 *
 * The money path, and how it stays safe:
 * 1. `request` is one short transaction: the payout moves to `sending` (it takes no more lines), the
 *    books are told its figures are final, and `payout.send_requested` is written. Nothing is sent.
 * 2. `execute` sends each transfer in three steps, none holding a lock across Stripe:
 *    a. a transaction (payment, then the seller's slot, then the payout row) re-checks the line for a
 *       dispute or refund opened since the press (such a line is held for the next payout instead)
 *       and writes the transfer as `pending` under its own idempotency key;
 *    b. Stripe is asked what it holds for the line, and the transfer is created only when it holds
 *       none, under that key;
 *    c. a transaction records the answer.
 * 3. An answer that is not clear (a timeout, a server error, a key clash) is `outcome_unknown` and
 *    is never sent again under a new key. Only a definite refusal leaves a line to retry.
 * 4. A last transaction settles the payout from its transfers (`settleSendOutcome`).
 */
export class PayoutSendService {
  private readonly metrics: IMoneyPathMetrics;

  constructor(private readonly deps: PayoutSendDeps) {
    this.metrics = deps.metrics ?? noMoneyPathMetrics;
  }

  private get stripe(): Stripe | null {
    return this.deps.stripeFactory.get();
  }

  // --- reading ---------------------------------------------------------------------------------

  private async readContext(payoutId: string): Promise<SendContext | null> {
    const { payoutRepo, sendRepo, connectRepo } = this.deps;
    const payout = await payoutRepo.findById(payoutId);
    if (!payout) return null;
    const [lines, disbursements, approvedLineIds, entity, sendRequestedAt] = await Promise.all([
      payoutRepo.listLines(payoutId),
      sendRepo.listStripeDisbursements(payoutId),
      sendRepo.listApprovedLineIds(payoutId),
      connectRepo.findLegalEntityById(payout.legalEntityId),
      sendRepo.findSendRequestedAt(payoutId),
    ]);
    const paymentIds = [
      ...new Set(
        lines.flatMap((line) => (line.kind === "sale" && line.paymentId ? [line.paymentId] : [])),
      ),
    ];
    const [chargeOfPayment, lotLabelOfPayment] = await Promise.all([
      sendRepo.findChargeIdsOfPayments(paymentIds),
      sendRepo.findLotLabelsOfPayments(paymentIds),
    ]);
    return {
      payout,
      lines,
      disbursements,
      chargeOfPayment,
      lotLabelOfPayment,
      approvedLineIds,
      accountId: entity?.stripeConnectAccountId ?? null,
      sendRequestedAt,
    };
  }

  /** What each charge can still fund: its amount less refunds less every transfer made from it. */
  private async chargeRemaining(
    stripe: Stripe,
    ctx: SendContext,
    chargeIds: string[],
  ): Promise<Map<string, number>> {
    const remaining = new Map<string, number>();
    if (chargeIds.length === 0) return remaining;
    const made = await this.deps.sendRepo.sumLiveTransfersByCharge(chargeIds);
    for (const chargeId of chargeIds) {
      let charge: Stripe.Charge;
      try {
        charge = await stripe.charges.retrieve(chargeId);
      } catch (error) {
        if (!(error instanceof StripeSdk.errors.StripeError)) throw error;
        this.deps.log.warn(
          { payoutId: ctx.payout.id, chargeId },
          "payout_send_charge_lookup_failed",
        );
        throw new ChargeLookupFailed(chargeId);
      }
      // A charge in another currency cannot fund a payout in pounds.
      const sameCurrency = charge.currency?.toLowerCase() === ctx.payout.currency.toLowerCase();
      const left = sameCurrency
        ? charge.amount - (charge.amount_refunded ?? 0) - (made.get(chargeId) ?? 0)
        : 0;
      remaining.set(chargeId, Math.max(0, left));
    }
    return remaining;
  }

  /**
   * `freeRefused`: a person has just pressed pay or retry, which starts a new round, so a line
   * refused earlier is sent again. Without it, a line refused in this round stays refused: only a
   * person's press sends it again, never the sweep, the reconcile or another pass.
   */
  private async planFor(
    stripe: Stripe,
    ctx: SendContext,
    options: { freeRefused: boolean },
  ): Promise<TransferPlan> {
    const sales = salesOf(ctx);
    const chargeRemaining = await this.chargeRemaining(stripe, ctx, chargesToCheck(ctx, sales));
    const plan = planTransfers({
      sales,
      otherLines: otherLinesOf(ctx),
      chargeRemaining,
      ...liveAmounts(ctx),
    });
    if (plan.ok && plan.netMinor !== minorOfAmount(ctx.payout.netAmount)) {
      return {
        ok: false,
        refusal: {
          code: "nothing_to_pay",
          message:
            "This payout's figures don't add up to what its lines come to. Check it before paying.",
        },
      };
    }
    if (plan.ok && !options.freeRefused) {
      const refused = refusedThisRound(ctx);
      return {
        ...plan,
        toSend: plan.toSend.filter((transfer) => !refused.has(transfer.lineId)),
        extraToSendMinor: refused.has(EXTRA_TARGET) ? 0 : plan.extraToSendMinor,
      };
    }
    return plan;
  }

  // --- pressing pay ------------------------------------------------------------------------------

  /**
   * Moves a payout to `sending` once it can be paid: its sales are funded, nothing is outside
   * Stripe or waiting on a dispute, the seller can receive money, and no transfer is in flight.
   */
  async request(input: SendRequest): Promise<SendRequestResult> {
    const stripe = this.stripe;
    if (!stripe) {
      return {
        ok: false,
        reason: "stripe_not_configured",
        message: "Stripe isn't connected on this site, so nothing was sent.",
      };
    }
    const ctx = await this.readContext(input.payoutId);
    if (!ctx)
      return { ok: false, reason: "payout_not_found", message: "That payout could not be found." };
    const startStatus = input.retry ? "failed" : "scheduled";
    if (ctx.payout.status !== startStatus) {
      return { ok: false, reason: "payout_state_changed", message: STATE_CHANGED };
    }
    if (
      input.expectedNetAmount !== undefined &&
      minorOfAmount(ctx.payout.netAmount) !== minorOfAmount(input.expectedNetAmount)
    ) {
      return { ok: false, reason: "figures_changed", message: FIGURES_CHANGED };
    }
    if (hasLegacyTransfer(ctx.disbursements)) {
      return {
        ok: false,
        reason: "legacy_transfer",
        message: "This payout was sent as one transfer. Check it in Stripe before paying it again.",
      };
    }
    if (!ctx.accountId) return { ok: false, reason: "no_connect_account", message: NO_ACCOUNT };
    if (!(await this.sellerCanReceive(ctx))) {
      return { ok: false, reason: "connect_not_ready", message: NOT_READY };
    }

    let plan: TransferPlan;
    try {
      plan = await this.planFor(stripe, ctx, { freeRefused: true });
    } catch (error) {
      if (error instanceof ChargeLookupFailed) {
        return { ok: false, reason: "stripe_unreachable", message: UNREACHABLE };
      }
      throw error;
    }
    if (!plan.ok) {
      return { ok: false, reason: plan.refusal.code, message: plan.refusal.message };
    }
    if (plan.toSend.length === 0 && plan.extraToSendMinor === 0) {
      return {
        ok: false,
        reason: "nothing_to_send",
        message: "There is nothing left to send on this payout.",
      };
    }
    const unsentLineIds = plan.toSend.map((transfer) => transfer.lineId);
    return await this.moveToSending(input, ctx, startStatus, unsentLineIds, plan);
  }

  private async moveToSending(
    input: SendRequest,
    ctx: SendContext,
    startStatus: "scheduled" | "failed",
    unsentLineIds: string[],
    plan: Extract<TransferPlan, { ok: true }>,
  ): Promise<SendRequestResult> {
    const { runner } = this.deps;
    return await runner.runInTransaction(async (tx): Promise<SendRequestResult> => {
      const r = this.deps.payoutRepoForTx(tx);
      const s = this.deps.sendRepoForTx(tx);
      // The seller's slot, then the payout row: the order every path that moves a payout takes.
      await r.lockOpenPayoutSlot(ctx.payout.legalEntityId);
      const locked = await r.findByIdForUpdate(ctx.payout.id);
      if (!locked || locked.status !== startStatus) {
        return { ok: false, reason: "payout_state_changed", message: STATE_CHANGED };
      }
      if (minorOfAmount(locked.netAmount) !== minorOfAmount(ctx.payout.netAmount)) {
        return { ok: false, reason: "figures_changed", message: FIGURES_CHANGED };
      }
      if (await r.hasLineInUnallocatedDispute(locked.id)) {
        return {
          ok: false,
          reason: "dispute_awaiting_allocation",
          message:
            "A dispute on this sale is waiting to be allocated. Allocate it first, then send.",
        };
      }
      if (await r.hasLinePaidOutsideStripe(locked.id)) {
        return {
          ok: false,
          reason: "paid_outside_stripe",
          message: "Buyer paid outside Stripe — pay this seller by bank transfer",
        };
      }
      const freeze = await r.findPayoutFreezeFacts(locked.id);
      const rows = await s.listStripeDisbursements(locked.id);
      const guard = evaluateStripePay({
        status: locked.status,
        failureReason: locked.failureReason,
        disbursements: rows.map((row) => ({
          id: row.id,
          method: "stripe" as const,
          lineId: row.lineId,
          status: row.status,
          amountMinor: row.amountMinor,
        })),
        unsentLineIds,
        outsideStripeApproved: freeze?.outsideStripeApproved ?? false,
      });
      if (!guard.ok) {
        return { ok: false, reason: "guard_refused", message: guard.refusal.message };
      }
      const moved = await r.updateStatusIfCurrent(locked.id, startStatus, {
        status: "sending",
        failureReason: null,
        processedAt: null,
      });
      if (!moved) return { ok: false, reason: "payout_state_changed", message: STATE_CHANGED };
      const events = this.deps.events.withTx(tx);
      // The books are told the figures are final the first time the payout leaves open; repeating
      // it on a retry is harmless.
      await announceBillDue(events, moved);
      await events.publish({
        aggregateType: "payout",
        aggregateId: moved.id,
        eventType: "payout.send_requested",
        payload: {
          legalEntityId: moved.legalEntityId,
          netAmount: moved.netAmount,
          currency: moved.currency,
          retry: input.retry,
          ...(input.note ? { note: input.note } : {}),
        },
        actorUserId: input.actorUserId,
        actingLegalEntityId: moved.legalEntityId,
      });
      return {
        ok: true,
        payout: moved,
        transfers: plan.toSend.length,
        extraMinor: plan.extraToSendMinor,
      };
    });
  }

  private async sellerCanReceive(ctx: SendContext): Promise<boolean> {
    const { connectRepo, accountSync, log } = this.deps;
    try {
      return (await accountSync.syncAccountFromStripe(ctx.payout.legalEntityId)).ready;
    } catch (error) {
      log.warn(
        { payoutId: ctx.payout.id, err: error instanceof Error ? error.message : String(error) },
        "stripe_connect_sync_degraded",
      );
      const entity = await connectRepo.findLegalEntityById(ctx.payout.legalEntityId);
      return entity ? connectReadyFromCachedEntity(entity) : false;
    }
  }

  // --- sending -------------------------------------------------------------------------------

  /**
   * Sends every transfer the payout still needs, then settles it. Safe to call again at any time,
   * by anyone: a transfer already written is resumed under its own key, one that exists is found
   * and kept, and nothing is created twice.
   */
  async execute(payoutId: string): Promise<SendExecution> {
    const stripe = this.stripe;
    if (!stripe) return { state: "waiting", reason: "stripe_not_configured" };
    // A line held mid-send changes the figures of the lines not yet sent: plan again. Each pass
    // either sends everything or holds a lot, so the number of passes is bounded by the lines.
    for (let pass = 0; pass < 200; pass += 1) {
      const ctx = await this.readContext(payoutId);
      if (!ctx || ctx.payout.status !== "sending") return { state: "not_sending" };
      if (!ctx.accountId) {
        return await this.settle(ctx, { planRefusal: NO_ACCOUNT, planned: [] });
      }
      const resolved = await this.resolveWhatIsInFlight(stripe, ctx);
      if (resolved === "unreachable") return { state: "waiting", reason: "stripe_unreachable" };
      let plan: TransferPlan;
      try {
        plan = await this.planFor(stripe, ctx, { freeRefused: false });
      } catch (error) {
        if (error instanceof ChargeLookupFailed)
          return { state: "waiting", reason: "stripe_unreachable" };
        throw error;
      }
      if (!plan.ok) {
        return await this.settle(ctx, { planRefusal: plan.refusal.message, planned: [] });
      }
      let held = false;
      for (const transfer of plan.toSend) {
        const outcome = await this.sendLine(stripe, ctx, transfer);
        if (outcome === "held") {
          held = true;
          break;
        }
        if (outcome === "stop") return { state: "waiting", reason: "stopped" };
      }
      if (held) continue;
      if (plan.extraToSendMinor > 0) {
        const outcome = await this.sendExtra(stripe, ctx, plan.extraToSendMinor);
        if (outcome === "stop") return { state: "waiting", reason: "stopped" };
      }
      const after = await this.readContext(payoutId);
      if (!after || after.payout.status !== "sending") return { state: "not_sending" };
      // What the plan wanted sent: settled by what has a transfer under the lock, never by a count
      // kept here (another pass may have written a transfer this one skipped).
      const planned = [
        ...plan.toSend.map((transfer) => transfer.lineId),
        ...(plan.extraToSendMinor > 0 ? [EXTRA_TARGET] : []),
      ];
      return await this.settle(after, { planRefusal: null, planned });
    }
    return { state: "waiting", reason: "too_many_passes" };
  }

  /**
   * Looks again at what Stripe holds for a transfer that was written but not answered. A row left
   * `pending` by a pass that died is sent under its own key; one whose outcome was unknown is only
   * looked up: finding the transfer settles it, finding nothing proves nothing.
   */
  private async resolveWhatIsInFlight(
    stripe: Stripe,
    ctx: SendContext,
  ): Promise<"done" | "unreachable"> {
    if (!ctx.accountId) return "done";
    for (const row of liveTransfers(ctx.disbursements)) {
      const input = {
        disbursement: row,
        legalEntityId: ctx.payout.legalEntityId,
        destinationAccountId: ctx.accountId,
        currency: ctx.payout.currency,
      };
      if (row.status === "pending") {
        const result = await runTransferStep(stripe, input, this.deps.retry);
        if (result.kind === "lookup_failed") return "unreachable";
        await this.record(ctx.payout.legalEntityId, row, result);
      } else if (row.status === "outcome_unknown") {
        const found = await lookUpUnknownTransfer(stripe, input, this.deps.retry);
        if (found.kind === "found") {
          await this.record(ctx.payout.legalEntityId, row, {
            kind: "created",
            transferId: found.transferId,
            adopted: true,
          });
        }
      }
    }
    return "done";
  }

  private async sendLine(
    stripe: Stripe,
    ctx: SendContext,
    transfer: PlannedTransfer,
  ): Promise<"sent" | "held" | "skipped" | "stop"> {
    const line = ctx.lines.find((candidate) => candidate.id === transfer.lineId);
    if (!line?.paymentId) return "skipped";
    const prepared = await this.writePending(ctx, {
      lineId: transfer.lineId,
      paymentId: line.paymentId,
      amountMinor: transfer.amountMinor,
      chargeId: transfer.chargeId,
    });
    if (prepared.kind !== "row") return prepared.kind;
    return await this.askStripe(stripe, ctx, prepared.row);
  }

  private async sendExtra(
    stripe: Stripe,
    ctx: SendContext,
    amountMinor: number,
  ): Promise<"sent" | "skipped" | "stop"> {
    const prepared = await this.writePending(ctx, {
      lineId: null,
      paymentId: null,
      amountMinor,
      chargeId: null,
    });
    if (prepared.kind === "held") return "skipped";
    if (prepared.kind !== "row") return prepared.kind;
    return await this.askStripe(stripe, ctx, prepared.row);
  }

  private async askStripe(
    stripe: Stripe,
    ctx: SendContext,
    row: SendDisbursement,
  ): Promise<"sent" | "stop"> {
    if (!ctx.accountId) return "stop";
    const result = await runTransferStep(
      stripe,
      {
        disbursement: row,
        legalEntityId: ctx.payout.legalEntityId,
        destinationAccountId: ctx.accountId,
        currency: ctx.payout.currency,
      },
      this.deps.retry,
    );
    if (result.kind === "lookup_failed") return "stop";
    await this.record(ctx.payout.legalEntityId, row, result);
    return "sent";
  }

  /**
   * Step (a): under the payment, the seller's slot and the payout row, checks the line once more
   * and writes the transfer as `pending`. A line whose payment has a dispute or buyer refund open
   * since the press is held for the next payout instead.
   */
  private async writePending(
    ctx: SendContext,
    target: {
      lineId: string | null;
      paymentId: string | null;
      amountMinor: number;
      chargeId: string | null;
    },
  ): Promise<{ kind: "row"; row: SendDisbursement } | { kind: "held" | "skipped" | "stop" }> {
    return await this.deps.runner.runInTransaction(async (tx) => {
      const r = this.deps.payoutRepoForTx(tx);
      const s = this.deps.sendRepoForTx(tx);
      const payoutId = ctx.payout.id;
      // Payment, then the seller's slot, then the payout row: the order refunds and runs take.
      if (target.paymentId) await r.lockPayment(target.paymentId);
      await r.lockOpenPayoutSlot(ctx.payout.legalEntityId);
      const locked = await r.findByIdForUpdate(payoutId);
      if (!locked || locked.status !== "sending") return { kind: "stop" } as const;
      if (target.paymentId) {
        const facts = await r.findPaymentOpenFacts(target.paymentId);
        if (facts.disputeOpen || facts.refundOpen) {
          const reason = facts.disputeOpen
            ? "A dispute opened on this lot while the payout was being paid"
            : "A buyer refund is in progress on this lot";
          const lineIds = await r.holdLinesOfPayment({
            payoutId,
            paymentId: target.paymentId,
            legalEntityId: ctx.payout.legalEntityId,
            cause: facts.disputeOpen ? "dispute" : "refund",
            reason,
          });
          if (lineIds.length === 0) return { kind: "skipped" } as const;
          const after = await recomputePayoutTotals(r, payoutId);
          await this.deps.events.withTx(tx).publish({
            aggregateType: "payout",
            aggregateId: payoutId,
            eventType: "payout.line_deferred",
            payload: {
              lineId: target.lineId,
              paymentId: target.paymentId,
              movedLineIds: lineIds,
              reason,
              netBefore: locked.netAmount,
              netAfter: after.netAmount,
              system: true,
            },
            actorUserId: null,
            actingLegalEntityId: ctx.payout.legalEntityId,
          });
          this.metrics.record("payout_send_line_held");
          return { kind: "held" } as const;
        }
      }
      const rows = await s.listStripeDisbursements(payoutId);
      const mine = rows.filter((row) => !row.legacy && row.lineId === target.lineId);
      const live = mine.find((row) => row.status !== "failed");
      if (live) return { kind: "skipped" } as const;
      const attempt = mine.reduce((max, row) => Math.max(max, row.attempt), 0) + 1;
      const idempotencyKey = target.lineId
        ? lineTransferKey({
            payoutId,
            lineId: target.lineId,
            amountMinor: target.amountMinor,
            attempt,
          })
        : extraTransferKey({ payoutId, amountMinor: target.amountMinor, attempt });
      const row = await s.insertPendingDisbursement({
        payoutId,
        lineId: target.lineId,
        amountMinor: target.amountMinor,
        attempt,
        idempotencyKey,
        sourceChargeId: target.chargeId,
      });
      if (!row) return { kind: "skipped" } as const;
      return { kind: "row", row } as const;
    });
  }

  /** Step (c): records Stripe's answer for one transfer, once, whoever else records it too. */
  private async record(
    legalEntityId: string,
    row: SendDisbursement,
    result: Exclude<Awaited<ReturnType<typeof runTransferStep>>, { kind: "lookup_failed" }>,
  ): Promise<void> {
    const patch: SettleDisbursementPatch =
      result.kind === "created"
        ? { status: "created", stripeTransferId: result.transferId, failureReason: null }
        : result.kind === "refused"
          ? {
              status: "failed",
              failureReason: transferFailureReason({
                outcomeUnknown: false,
                errorCode: result.code,
                errorMessage: result.message,
              }),
            }
          : { status: "outcome_unknown", failureReason: result.message };
    let settled: SendDisbursement | null;
    try {
      settled = await this.settleRow(legalEntityId, row, patch, result);
    } catch (error) {
      // The transfer's ID is already held by another row: it is not ours to take; a person looks.
      if (!isUniqueViolation(error)) throw error;
      settled = await this.settleRow(
        legalEntityId,
        row,
        { status: "outcome_unknown", failureReason: "transfer_blocked: transfer_linked_elsewhere" },
        { kind: "unknown", cause: "blocked", message: "transfer_linked_elsewhere" },
      );
    }
    if (settled) this.metrics.record(`payout_send_transfer_${patch.status}`);
  }

  private async settleRow(
    legalEntityId: string,
    row: SendDisbursement,
    patch: SettleDisbursementPatch,
    result: Exclude<Awaited<ReturnType<typeof runTransferStep>>, { kind: "lookup_failed" }>,
  ): Promise<SendDisbursement | null> {
    return await this.deps.runner.runInTransaction(async (tx) => {
      const s = this.deps.sendRepoForTx(tx);
      // `pending` or `outcome_unknown` only: Stripe's own event may have recorded it already.
      const settled = await s.settleDisbursement(row.id, ["pending", "outcome_unknown"], patch);
      if (!settled) return null;
      const base = {
        legalEntityId: legalEntityId,
        disbursementId: row.id,
        lineId: row.lineId,
        amountMinor: row.amountMinor,
      };
      const events = this.deps.events.withTx(tx);
      const publish = (eventType: string, payload: Record<string, unknown>) =>
        events.publish({
          aggregateType: "payout",
          aggregateId: row.payoutId,
          eventType,
          payload: { ...base, ...payload },
          actorUserId: null,
          actingLegalEntityId: legalEntityId,
        });
      if (result.kind === "created") {
        await publish("payout.disbursement_created", {
          stripeTransferId: result.transferId,
          adopted: result.adopted,
        });
      } else if (result.kind === "refused") {
        await publish("payout.disbursement_failed", {
          stripeErrorCode: result.code,
          balanceInsufficient: result.balanceInsufficient,
        });
      } else {
        await publish("payout.disbursement_outcome_unknown", { cause: result.cause });
      }
      return settled;
    });
  }

  /**
   * Settles the payout from its transfers as they stand, sending nothing. Used after a transfer was
   * given up on: the payout then ends `failed` with what was sent, and staff send the rest.
   */
  async settleAsIs(payoutId: string): Promise<SendExecution> {
    const ctx = await this.readContext(payoutId);
    if (!ctx || ctx.payout.status !== "sending") return { state: "not_sending" };
    return await this.settle(ctx, { planRefusal: null, planned: [] });
  }

  // --- reconciling a transfer whose outcome is unknown -----------------------------------------------

  /**
   * Asks Stripe again about one transfer whose outcome was unknown. Found: it is recorded as
   * created. Not found for a full period: it is recorded as not sent, so the line can be sent again
   * under a new key. Anything else changes nothing; `alert` says a person should be told.
   */
  async reconcileTransfer(disbursementId: string, now: Date): Promise<ReconcileResult> {
    const stripe = this.stripe;
    if (!stripe) return { change: "unchanged", alert: false, payoutId: null };
    const row = await this.deps.sendRepo.findDisbursement(disbursementId);
    if (!row || row.status !== "outcome_unknown") {
      return { change: "unchanged", alert: false, payoutId: row?.payoutId ?? null };
    }
    const payout = await this.deps.payoutRepo.findById(row.payoutId);
    const entity = payout
      ? await this.deps.connectRepo.findLegalEntityById(payout.legalEntityId)
      : null;
    if (!payout || !entity?.stripeConnectAccountId) {
      return { change: "unchanged", alert: true, payoutId: row.payoutId };
    }
    const lookup = await lookUpUnknownTransfer(
      stripe,
      {
        disbursement: row,
        legalEntityId: payout.legalEntityId,
        destinationAccountId: entity.stripeConnectAccountId,
        currency: payout.currency,
      },
      this.deps.retry,
    );
    const judgement = judgeUnresolvedTransfer({
      status: "outcome_unknown",
      // Unknown since the answer was lost, which is when the row last changed, not when it was written.
      unresolvedSince: row.updatedAt,
      lookup: lookup.kind,
      now,
    });
    if (judgement.adopt && lookup.kind === "found") {
      await this.record(payout.legalEntityId, row, {
        kind: "created",
        transferId: lookup.transferId,
        adopted: true,
      });
      return { change: "adopted", alert: false, payoutId: row.payoutId };
    }
    if (judgement.expire) {
      await this.record(payout.legalEntityId, row, {
        kind: "refused",
        code: "not_found_after_24h",
        message: "Stripe holds no transfer for this line a full day after it was asked for",
        balanceInsufficient: false,
      });
      return { change: "expired", alert: false, payoutId: row.payoutId };
    }
    return { change: "unchanged", alert: judgement.alert, payoutId: row.payoutId };
  }

  // --- settling the payout -------------------------------------------------------------------------

  /** The last transaction: the payout takes the status its transfers give it. */
  private async settle(
    seen: SendContext,
    input: { planRefusal: string | null; planned: string[] },
  ): Promise<SendExecution> {
    const { runner } = this.deps;
    const result = await runner.runInTransaction(async (tx): Promise<SendExecution> => {
      const r = this.deps.payoutRepoForTx(tx);
      const s = this.deps.sendRepoForTx(tx);
      await r.lockOpenPayoutSlot(seen.payout.legalEntityId);
      const locked = await r.findByIdForUpdate(seen.payout.id);
      if (!locked || locked.status !== "sending") return { state: "not_sending" };
      const rows = (await s.listStripeDisbursements(locked.id)).filter((row) => !row.legacy);
      const outcome = settleSendOutcome({
        netMinor: minorOfAmount(locked.netAmount),
        transfers: rows.map((row) => ({
          lineId: row.lineId,
          status: row.status,
          amountMinor: row.amountMinor,
          attempt: row.attempt,
          failureCode: failureCodeOf(row.failureReason),
        })),
        // A transfer the plan wanted that has no row at all, read under the lock.
        unsentCount: input.planned.filter((target) => !rows.some((row) => targetOf(row) === target))
          .length,
        planRefusal: input.planRefusal,
      });
      if (outcome.status === "sending") {
        return { state: "waiting", reason: "transfers_in_flight" };
      }
      const events = this.deps.events.withTx(tx);
      if (outcome.status === "failed") {
        const moved = await r.updateStatusIfCurrent(locked.id, "sending", {
          status: "failed",
          processedAt: new Date(),
          failureReason: transferFailureReason({
            outcomeUnknown: false,
            errorCode: outcome.firstFailureCode ?? "partial_send",
            errorMessage: outcome.message,
          }),
        });
        if (!moved) return { state: "not_sending" };
        await events.publish({
          aggregateType: "payout",
          aggregateId: moved.id,
          eventType: "payout.transfer_failed",
          payload: {
            legalEntityId: moved.legalEntityId,
            stripeErrorCode: outcome.firstFailureCode ?? "partial_send",
            stripeErrorMessage: outcome.message,
            amountCents: minorOfAmount(moved.netAmount),
            currency: moved.currency,
          },
          actorUserId: null,
          actingLegalEntityId: moved.legalEntityId,
        });
        return { state: "settled", payout: moved, message: outcome.message };
      }
      const moved = await r.updateStatusIfCurrent(locked.id, "sending", {
        status: "in_transit",
        processedAt: null,
        failureReason: null,
      });
      if (!moved) return { state: "not_sending" };
      await events.publish({
        aggregateType: "payout",
        aggregateId: moved.id,
        eventType: "payout.transfer_initiated",
        payload: {
          legalEntityId: moved.legalEntityId,
          amountCents: outcome.sentMinor,
          currency: moved.currency,
          stripeConnectAccountId: seen.accountId,
          transferCount: rows.filter((row) => row.status === "created").length,
        },
        actorUserId: null,
        actingLegalEntityId: moved.legalEntityId,
      });
      // Stripe may have confirmed every transfer before the payout got here.
      const paid = await settlePaidIfConfirmed({ r, s, events, payoutId: moved.id });
      return { state: "settled", payout: paid ?? moved, message: outcome.message };
    });
    return result;
  }
}

function failureCodeOf(reason: string | null): string | null {
  const match = /^stripe_transfer_failed: (\S+) - /.exec(reason ?? "");
  return match?.[1] ?? null;
}

function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}
