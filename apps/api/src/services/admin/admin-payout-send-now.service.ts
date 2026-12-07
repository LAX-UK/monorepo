import { connectRequirementsAttentionCount } from "@auction/connect";
import {
  type SendNowDecision,
  type SendNowFacts,
  type SendNowRefusal,
  type SendNowRefusalCode,
  evaluateSendNow,
  moneyEq,
} from "@auction/domain";
import type { PayoutSendService, SendRequestResult } from "@auction/finance-runtime";
import type {
  ILegalEntityRepository,
  IPayoutRepository,
  IPayoutSendRepository,
  IUserRepository,
} from "@auction/persistence/interfaces";
import type { LegalEntity, Payout } from "@auction/types";
import type { IDomainEventSink } from "../domain-event-sink.js";
import {
  IDEMPOTENCY_PENDING_VALUE,
  type IIdempotencyStore,
} from "../interfaces/idempotency-store.js";
import { PayoutNotFoundError } from "../interfaces/payout.js";

/** What Send now needs of the send service: press pay, then send. */
export type IPayoutSender = Pick<PayoutSendService, "request" | "execute">;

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
  | "partly_sent"
  | "charge_too_small"
  | "unapproved_extra"
  | "nothing_to_send"
  | "legacy_transfer";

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

/** What staff read when the send service refuses a press, by the reason it gives. */
const REQUEST_REASONS: Record<string, SendNowRefusalReason> = {
  stripe_not_configured: "stripe_not_configured",
  payout_not_found: "payout_state_changed",
  payout_state_changed: "payout_state_changed",
  figures_changed: "figures_changed",
  no_connect_account: "no_stripe_account",
  connect_not_ready: "stripe_setup_incomplete",
  dispute_awaiting_allocation: "dispute_awaiting_allocation",
  paid_outside_stripe: "paid_outside_stripe",
  legacy_transfer: "legacy_transfer",
  stripe_unreachable: "source_lookup_failed",
  nothing_to_send: "nothing_to_send",
  nothing_to_pay: "nothing_to_pay",
  no_source_payment: "no_source_payment",
  unapproved_extra: "unapproved_extra",
  charge_too_small: "charge_too_small",
  invalid_amount: "internal_misconfiguration",
  totals_differ: "internal_misconfiguration",
  sent_more_than_owed: "internal_misconfiguration",
  guard_refused: "already_in_flight",
};

/** Stripe did not say whether a transfer exists. */
const OUTCOME_UNKNOWN = {
  reason: "outcome_unknown" as const,
  message:
    "We couldn't confirm every transfer with Stripe. Check the payout in Stripe, and don't pay it another way until it's settled.",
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
    private readonly sender: IPayoutSender,
    private readonly events: IDomainEventSink,
    private readonly claims: IIdempotencyStore,
    private readonly users: Pick<IUserRepository, "findById">,
    private readonly approvals: Pick<IPayoutSendRepository, "listApprovedLineIds">,
  ) {}

  /** The shared rule over the facts read now; on success, the seller's Stripe account too. */
  private async decide(
    payout: Payout,
  ): Promise<{ ok: true; accountId: string } | { ok: false; refusal: SendNowRefusal }> {
    const [lines, paidOutsideStripe, entity, approvedLineIds] = await Promise.all([
      this.payouts.listLines(payout.id),
      this.payouts.hasLinePaidOutsideStripe(payout.id),
      this.legalEntities.findById(payout.legalEntityId),
      this.approvals.listApprovedLineIds(payout.id),
    ]);
    const decision = evaluateSendNow({
      payout,
      lines,
      paidOutsideStripe,
      destination: destinationOf(entity),
      approvedLineIds,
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

      const requested = await this.sender.request({
        payoutId: payout.id,
        actorUserId,
        expectedNetAmount: request.expectedNetAmount,
        retry: false,
        note: request.note,
      });
      if (!requested.ok) {
        const refusal = this.requestRefusal(requested);
        await this.recordRefusal(actorUserId, payout, refusal);
        return { ok: false, ...refusal };
      }
      // Pay is pressed: from here the payout is `sending`, and whatever happens it is not paid again.
      sent = true;
      const execution = await this.sender.execute(payout.id);
      const updated = await this.payouts.findById(payout.id);
      if (!updated) throw new PayoutNotFoundError();
      if (execution.state === "settled" && updated.status === "failed") {
        return { ok: false, reason: "partly_sent", message: execution.message };
      }
      if (execution.state === "waiting") return { ok: false, ...OUTCOME_UNKNOWN };
      return { ok: true, payout: updated };
    } finally {
      // After a send the claim stays until it expires, so a press just after it is told who sent.
      if (!sent) await this.claims.delete(key);
    }
  }

  /** What staff read when the send service turns a press away: nothing was sent. */
  private requestRefusal(result: Extract<SendRequestResult, { ok: false }>): {
    reason: SendNowRefusalReason;
    message: string;
  } {
    return {
      reason: REQUEST_REASONS[result.reason] ?? "internal_misconfiguration",
      message: result.message,
    };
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
