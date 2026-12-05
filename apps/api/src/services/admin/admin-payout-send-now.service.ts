import { connectRequirementsAttentionCount } from "@auction/connect";
import {
  PAID_OUTSIDE_STRIPE_REASON,
  PAY_BY_HAND_ADVICE,
  type SendNowDecision,
  type SendNowFacts,
  type SendNowRefusal,
  type SendNowRefusalCode,
  evaluateSendNow,
  lastTransferOutcomeUnknown,
  moneyEq,
} from "@auction/domain";
import type {
  ILegalEntityRepository,
  IPayoutRepository,
  IUserRepository,
} from "@auction/persistence/interfaces";
import type { LegalEntity, Payout } from "@auction/types";
import type { IDomainEventSink } from "../domain-event-sink.js";
import {
  IDEMPOTENCY_PENDING_VALUE,
  type IIdempotencyStore,
} from "../interfaces/idempotency-store.js";
import { PayoutNotFoundError } from "../interfaces/payout.js";
import type { IConnectTransferInitiator } from "../interfaces/stripe-connect.js";

/** What the dialog and the Send now button are told about one payout. */
export type SendNowPreview =
  | {
      eligible: true;
      /** The net the person confirms, in pounds as the payout stores it. */
      netAmount: string;
      currency: string;
      /** "Stripe account ending 4821"; the account id itself never leaves the API. */
      destination: string;
    }
  | { eligible: false; code: SendNowRefusalCode; message: string };

export type SendNowRefusalReason =
  | SendNowRefusalCode
  | "figures_changed"
  | "already_in_flight"
  | "payout_state_changed"
  | "dispute_awaiting_allocation"
  | "transfer_blocked"
  | "stripe_error"
  | "stripe_not_configured"
  | "internal_misconfiguration"
  | "outcome_unknown"
  | "source_lookup_failed"
  | "transfer_created_unrecorded";

export type SendNowOutcome =
  | { ok: true; payout: Payout }
  | { ok: false; reason: SendNowRefusalReason; message: string };

export type SendNowRequest = {
  /** The net the person saw in the dialog; the payout is refused when it is anything else. */
  expectedNetAmount: string;
  note?: string | undefined;
};

/** A claim outlives the transfer call, and ends by itself if the process dies. */
const CLAIM_TTL_SECONDS = 120;
const NO_ACCOUNT = "This seller has no Stripe account to send money to.";
const UNKNOWN_PERSON = "someone else";

const FIGURES_CHANGED =
  "The figures changed while you were looking. Check the new total and pay again.";
const STATE_CHANGED =
  "This payout was sent or changed while you were looking. Refresh and check it.";

/** What staff read when the transfer step refuses, by the reason it gives. */
const TRANSFER_REFUSALS: Record<string, { reason: SendNowRefusalReason; message: string }> = {
  stripe_not_configured: {
    reason: "stripe_not_configured",
    message: "Stripe isn't connected on this site, so nothing was sent.",
  },
  internal_misconfiguration: {
    reason: "internal_misconfiguration",
    message: "Something went wrong. Check the payout before trying again.",
  },
  source_lookup_failed: {
    reason: "source_lookup_failed",
    message: "Stripe didn't answer; nothing was sent. Try again.",
  },
  source_charge_unavailable: {
    reason: "no_source_payment",
    message: `Stripe couldn't tie this transfer to the buyer's payment, so nothing was sent. ${PAY_BY_HAND_ADVICE}`,
  },
  payout_already_processed: { reason: "payout_state_changed", message: STATE_CHANGED },
  payout_changed: { reason: "figures_changed", message: FIGURES_CHANGED },
  entity_not_found: { reason: "no_stripe_account", message: "The seller could not be found." },
  no_connect_account: { reason: "no_stripe_account", message: NO_ACCOUNT },
  connect_not_ready: {
    reason: "stripe_setup_incomplete",
    message: "The seller's Stripe set-up isn't finished, so they can't receive a transfer yet.",
  },
  negative_net_amount: {
    reason: "nothing_to_pay",
    message: "There is nothing to pay on this payout.",
  },
  dispute_awaiting_allocation: {
    reason: "dispute_awaiting_allocation",
    message: "A dispute on this sale is waiting to be allocated. Allocate it first, then send.",
  },
  paid_outside_stripe: { reason: "paid_outside_stripe", message: PAID_OUTSIDE_STRIPE_REASON },
  transfer_blocked: {
    reason: "transfer_blocked",
    message:
      "Stripe already holds a transfer for this payout, so it is blocked. Resolve it from the payout.",
  },
  stripe_error: {
    reason: "stripe_error",
    message: "Stripe declined the transfer. The reason is shown on the payout.",
  },
};

const UNKNOWN_TRANSFER_REFUSAL = {
  reason: "internal_misconfiguration" as const,
  message: "The transfer could not be sent. Check the payout before trying again.",
};

/** The transfer was created, but the payout could not be marked: money has moved. */
const CREATED_UNRECORDED = {
  reason: "transfer_created_unrecorded" as const,
  message:
    "A transfer was created, but the payout could not be updated. Don't pay this another way; check it in Stripe.",
};

/** Stripe did not say whether the transfer exists. */
const OUTCOME_UNKNOWN = {
  reason: "outcome_unknown" as const,
  message:
    "We couldn't confirm the transfer with Stripe. Check it in Stripe, and don't pay this another way until it's settled.",
};

/** "Already being paid by Sam Reid."; the name is the one the claim recorded, when it has one. */
function alreadyBeingPaid(holder: string | null): SendNowOutcome {
  const name = holder && holder !== IDEMPOTENCY_PENDING_VALUE ? holder : UNKNOWN_PERSON;
  return { ok: false, reason: "already_in_flight", message: `Already being paid by ${name}.` };
}

function refusalOf(decision: SendNowDecision): { ok: false; refusal: SendNowRefusal } {
  return decision.ok
    ? { ok: false, refusal: { code: "no_stripe_account", message: NO_ACCOUNT } }
    : decision;
}

function claimKey(payoutId: string): string {
  return `payout-send-now:${payoutId}`;
}

function destinationLabel(accountId: string): string {
  return `Stripe account ending ${accountId.slice(-4)}`;
}

function destinationOf(
  entity: Pick<
    LegalEntity,
    | "stripeConnectAccountId"
    | "stripeConnectPayoutsEnabled"
    | "stripeConnectRequirementsCurrentlyDue"
    | "stripeConnectRequirementsErrors"
    | "stripeConnectDisabledReason"
  > | null,
): SendNowFacts["destination"] {
  if (!entity?.stripeConnectAccountId) return { hasAccount: false, ready: false };
  const ready =
    entity.stripeConnectPayoutsEnabled &&
    connectRequirementsAttentionCount(
      entity.stripeConnectRequirementsCurrentlyDue,
      entity.stripeConnectRequirementsErrors,
    ) === 0 &&
    !entity.stripeConnectDisabledReason?.trim();
  return { hasAccount: true, ready };
}

/**
 * Lets staff send one payout from the dashboard: a single sale, paid through the one existing
 * Stripe transfer. The rule for what may be sent lives in `evaluateSendNow`, shared with the
 * preview the button reads. A request is bound to the amount the person confirmed, and a claim on
 * the payout names who is sending it, so a second person pressing at the same time is told who
 * got there first. The payout row lock inside the transfer step stays the real guard against a
 * double send.
 */
export class AdminPayoutSendNowService {
  constructor(
    private readonly payouts: Pick<
      IPayoutRepository,
      "findById" | "listLines" | "hasLinePaidOutsideStripe"
    >,
    private readonly legalEntities: Pick<ILegalEntityRepository, "findById">,
    private readonly transfers: Pick<IConnectTransferInitiator, "initiateTransfer">,
    private readonly events: IDomainEventSink,
    private readonly claims: IIdempotencyStore,
    private readonly users: Pick<IUserRepository, "findById">,
  ) {}

  /** The shared rule over the facts read now; on success, the seller's Stripe account too. */
  private async decide(
    payout: Payout,
  ): Promise<{ ok: true; accountId: string } | { ok: false; refusal: SendNowRefusal }> {
    const [lines, paidOutsideStripe, entity] = await Promise.all([
      this.payouts.listLines(payout.id),
      this.payouts.hasLinePaidOutsideStripe(payout.id),
      this.legalEntities.findById(payout.legalEntityId),
    ]);
    const decision = evaluateSendNow({
      payout,
      lines,
      paidOutsideStripe,
      destination: destinationOf(entity),
    });
    const accountId = entity?.stripeConnectAccountId;
    // `evaluateSendNow` refuses a seller with no account, so a pass always has one.
    return decision.ok && accountId ? { ok: true, accountId } : refusalOf(decision);
  }

  /** Whether the payout can be sent now, and what the confirm dialog shows about where it goes. */
  async preview(payoutId: string): Promise<SendNowPreview> {
    const payout = await this.payouts.findById(payoutId);
    if (!payout) throw new PayoutNotFoundError();
    const decision = await this.decide(payout);
    if (!decision.ok) return { eligible: false, ...decision.refusal };
    return {
      eligible: true,
      netAmount: payout.netAmount,
      currency: payout.currency,
      destination: destinationLabel(decision.accountId),
    };
  }

  async send(
    actorUserId: string,
    payoutId: string,
    request: SendNowRequest,
  ): Promise<SendNowOutcome> {
    const payout = await this.payouts.findById(payoutId);
    if (!payout) throw new PayoutNotFoundError();

    // A payout someone has just sent is no longer waiting, but the useful answer is who sent it.
    const key = claimKey(payoutId);
    const holder = await this.claims.get(key);
    if (holder && payout.status !== "scheduled") return alreadyBeingPaid(holder);

    const decision = await this.decide(payout);
    if (!decision.ok) {
      return { ok: false, reason: decision.refusal.code, message: decision.refusal.message };
    }
    if (!moneyEq(payout.netAmount, request.expectedNetAmount)) {
      return { ok: false, reason: "figures_changed", message: FIGURES_CHANGED };
    }

    if (!(await this.claims.tryClaim(key, CLAIM_TTL_SECONDS))) {
      return alreadyBeingPaid(await this.claims.get(key));
    }
    let sent = false;
    try {
      await this.claims.setWithExpiry(key, await this.nameOf(actorUserId), CLAIM_TTL_SECONDS);
      await this.events.publish({
        aggregateType: "payout",
        aggregateId: payout.id,
        eventType: "payout.send_now_requested",
        payload: {
          legalEntityId: payout.legalEntityId,
          netAmount: payout.netAmount,
          currency: payout.currency,
          ...(request.note ? { note: request.note } : {}),
        },
        actorUserId,
        actingLegalEntityId: payout.legalEntityId,
      });

      const result = await this.transfers.initiateTransfer(payout.id, {
        expectedNetAmount: request.expectedNetAmount,
        requireSourceCharge: true,
      });
      if (!result.ok) {
        const refusal = await this.refusalFor(result, payout.id);
        await this.recordRefusal(actorUserId, payout, refusal);
        return { ok: false, ...refusal };
      }
      const updated = await this.payouts.findById(payout.id);
      if (!updated) throw new PayoutNotFoundError();
      sent = true;
      return { ok: true, payout: updated };
    } finally {
      // After a send the claim stays until it expires, so a press just after it is told who sent.
      if (!sent) await this.claims.delete(key);
    }
  }

  /**
   * What staff read when the transfer step refuses. Two refusals may follow money moving, so they
   * never say "nothing was sent": a transfer created but not recorded, and a Stripe error whose
   * outcome the payout records as unknown.
   */
  private async refusalFor(
    result: Extract<
      Awaited<ReturnType<IConnectTransferInitiator["initiateTransfer"]>>,
      { ok: false }
    >,
    payoutId: string,
  ): Promise<{ reason: SendNowRefusalReason; message: string }> {
    if (result.stripeErrorCode === "payout_transfer_status_cas_miss") return CREATED_UNRECORDED;
    if (result.reason === "stripe_error") {
      const current = await this.payouts.findById(payoutId);
      if (current && lastTransferOutcomeUnknown(current)) return OUTCOME_UNKNOWN;
    }
    return TRANSFER_REFUSALS[result.reason] ?? UNKNOWN_TRANSFER_REFUSAL;
  }

  /** The request was recorded before the transfer was tried, so its refusal is recorded too. */
  private async recordRefusal(
    actorUserId: string,
    payout: Payout,
    refusal: { reason: SendNowRefusalReason; message: string },
  ): Promise<void> {
    await this.events.publish({
      aggregateType: "payout",
      aggregateId: payout.id,
      eventType: "payout.send_now_refused",
      payload: {
        legalEntityId: payout.legalEntityId,
        netAmount: payout.netAmount,
        currency: payout.currency,
        reason: refusal.reason,
      },
      actorUserId,
      actingLegalEntityId: payout.legalEntityId,
    });
  }

  private async nameOf(userId: string): Promise<string> {
    const user = await this.users.findById(userId);
    return user?.name?.trim() || UNKNOWN_PERSON;
  }
}
