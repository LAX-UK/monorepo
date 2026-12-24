import type { Database } from "@auction/db";
import {
  bidReference,
  decideBidAmount,
  minorUnitsToMoneyString,
  numberToMoneyString,
  parseMoneyToMinorUnits,
} from "@auction/domain";
import type {
  IBidCeilingReader,
  ILargeBidConfirmationUseStore,
} from "@auction/persistence/interfaces";
import { BidError } from "../bid-error.js";
import type { IDomainEventSink, PlaceBidInput } from "../ports.js";
import {
  type BidAmountChannel,
  bidAmountChannel,
  isStaffBidChannel,
} from "./bid-amount-channel.js";
import { type BidAmountLot, bidAmountFactsFor } from "./bid-amount-facts.js";
import {
  type BidAmountGuardOutcome,
  type CeilingAction,
  type CeilingDecision,
  type ConfirmAction,
  type ConfirmationEvidence,
  type LargeBidConfirmMode,
  type LargeDecision,
  decideCeilingStage,
  decideConfirmStage,
} from "./bid-amount-guard.decision.js";
import { committedAmount } from "./bid-placement-limit.guard.js";
import type {
  ILargeBidConfirmationTokens,
  LargeBidConfirmationClaims,
  LargeBidConfirmationRejection,
} from "./large-bid-confirmation.tokens.js";

/** What the guard reads of a placement. The pipeline and the absentee booking pass the same shape. */
export type BidAmountGuardInput = Pick<
  PlaceBidInput,
  | "placedByUserId"
  | "buyerLegalEntityId"
  | "lotId"
  | "amount"
  | "maxAutoBidAmount"
  | "placement"
  | "amountChannel"
  | "largeBidConfirmation"
  | "absenteeReplay"
>;

/** Counts and logs what the guard decided. Carries no names, emails or amounts. */
export interface IBidAmountGuardObserver {
  record(event: {
    outcome: BidAmountGuardOutcome;
    channel: BidAmountChannel;
    lotId: string;
    /** The amount divided by its reference, rounded; `null` when there is no reference. */
    multiple: number | null;
    /** Why a token was not accepted, when one was sent. */
    rejection?: LargeBidConfirmationRejection | undefined;
  }): void;
}

/** Reads the lot as it stands, for the early check made before the lot is locked. */
export interface IBidAmountLotReader {
  findById(lotId: string): Promise<BidAmountLot | null>;
}

/** What the transaction keeps from the ceiling stage and hands to the confirmation stage. */
export type BidAmountAssessment = {
  /** The lot's effective ceiling, for the proxy answers that follow. */
  ceiling: string;
  /** Set when an absentee maximum above the ceiling was capped at it: the maximum to use instead. */
  cappedMaximum: number | undefined;
  readonly plan: ConfirmationPlan;
  /**
   * Outcomes that are counted only once the transaction has committed (`confirmed`,
   * `capped_ceiling`), so a rolled-back bid is never counted. See `recordCommitted`.
   */
  readonly afterCommit: BidAmountGuardOutcome[];
};

type ConfirmationPlan = {
  action: ConfirmAction;
  lotId: string;
  channel: BidAmountChannel;
  claims: LargeBidConfirmationClaims;
  /** The bidder the amount is for; on a staff channel `claims.userId` is the clerk instead. */
  bidderUserId: string;
  multiple: number | null;
};

/**
 * The server side of the bid amount rules: the ceiling and the large-bid confirmation. It takes
 * the decision from `decideBidAmount` and `effectiveCeiling`, and applies it: refuses, caps, asks
 * for a confirmation token or accepts one. There is no rule logic here, only the wiring to the
 * lot, the ceiling reader, the token service, the use store and the audit events.
 */
export interface IBidAmountGuard {
  /**
   * The early check on the lot as it stands (not locked): refuses what is certain to be refused,
   * so most refusals come back before a transaction is opened. Records nothing as used. The check
   * inside the transaction is the one that decides.
   */
  assertBeforeTransaction(input: BidAmountGuardInput): Promise<void>;
  /**
   * Stage one inside the bid transaction, with the lot locked: the ceiling. Throws a `BidError`
   * when the amount is above it.
   */
  assessInTransaction(
    tx: Database,
    input: BidAmountGuardInput,
    lot: BidAmountLot,
  ): Promise<BidAmountAssessment>;
  /**
   * Stage two inside the bid transaction, after the organisation limits: the large-bid
   * confirmation. A valid token is recorded as used in this transaction, so it commits or rolls
   * back with the bid. Throws a `BidError` when a confirmation is needed and not given. `true`
   * when a large amount was confirmed with a token here.
   */
  confirmInTransaction(tx: Database, assessment: BidAmountAssessment): Promise<boolean>;
  /**
   * Call once the bid transaction has committed: counts the outcomes held back until then
   * (`confirmed`, `capped_ceiling`). Never throws.
   */
  recordCommitted(assessment: BidAmountAssessment | null | undefined): void;
}

export type BidAmountGuardDeps = {
  ceilings: IBidCeilingReader;
  lots: IBidAmountLotReader;
  /** `null` where no token can be issued (the worker); then `enforce` fails closed. */
  tokens: ILargeBidConfirmationTokens | null;
  uses: ILargeBidConfirmationUseStore;
  mode: LargeBidConfirmMode;
  observer: IBidAmountGuardObserver;
  domainEventSink: IDomainEventSink | null;
};

export class BidAmountGuard implements IBidAmountGuard {
  constructor(private readonly deps: BidAmountGuardDeps) {}

  async assertBeforeTransaction(input: BidAmountGuardInput): Promise<void> {
    const lot = await this.deps.lots.findById(input.lotId);
    if (!lot) return; // The transaction answers "not found".
    const ceiling = await this.deps.ceilings.forLot(input.lotId);
    if (ceiling === null) return;
    const evaluated = this.evaluate(input, lot, ceiling);
    if (evaluated.ceilingAction.type === "refuse") {
      this.observe("refused_ceiling", evaluated.plan);
      throw ceilingRefusal(evaluated.ceilingAction.decision);
    }
    if (
      evaluated.ceilingAction.type === "proceed" &&
      evaluated.plan.action.type === "require_confirmation"
    ) {
      this.observe(
        evaluated.plan.action.rejected ? "confirm_invalid" : "confirm_required",
        evaluated.plan,
        evaluated.plan.action.rejected ?? undefined,
      );
      throw this.confirmationRefusal(evaluated.plan, evaluated.plan.action);
    }
  }

  async assessInTransaction(
    tx: Database,
    input: BidAmountGuardInput,
    lot: BidAmountLot,
  ): Promise<BidAmountAssessment> {
    // Read on the transaction, not a second pool connection, while the lot is locked.
    const ceiling = await this.deps.ceilings.forLot(input.lotId, tx);
    if (ceiling === null) throw new BidError("Lot not found", 404);
    const { ceilingAction, plan } = this.evaluate(input, lot, ceiling);
    if (ceilingAction.type === "refuse") {
      this.observe("refused_ceiling", plan);
      throw ceilingRefusal(ceilingAction.decision);
    }
    if (ceilingAction.type === "cap_maximum") {
      await this.recordCapped(tx, input, plan, ceilingAction);
      return {
        ceiling,
        cappedMaximum: Number.parseFloat(ceilingAction.ceiling),
        plan,
        afterCommit: ["capped_ceiling"],
      };
    }
    return { ceiling, cappedMaximum: undefined, plan, afterCommit: [] };
  }

  async confirmInTransaction(tx: Database, assessment: BidAmountAssessment): Promise<boolean> {
    const { plan } = assessment;
    const { action } = plan;
    switch (action.type) {
      case "proceed":
        return false;
      case "shadow_would_confirm":
        this.observe("shadow_would_confirm", plan);
        return false;
      case "require_confirmation":
        this.observe(
          action.rejected ? "confirm_invalid" : "confirm_required",
          plan,
          action.rejected ?? undefined,
        );
        throw this.confirmationRefusal(plan, action);
      case "accept_confirmation": {
        const claimed = await this.deps.uses.claim(action.tokenId, tx);
        if (!claimed) {
          // Used before: by a retry of this request, or by one that raced it and won.
          this.observe("confirm_invalid", plan, "used");
          throw this.confirmationRefusal(plan, {
            type: "require_confirmation",
            large: action.large,
            rejected: "used",
          });
        }
        await this.recordConfirmed(tx, plan, action.large);
        assessment.afterCommit.push("confirmed");
        return true;
      }
    }
  }

  recordCommitted(assessment: BidAmountAssessment | null | undefined): void {
    if (!assessment) return;
    for (const outcome of assessment.afterCommit) this.observe(outcome, assessment.plan);
    assessment.afterCommit.length = 0;
  }

  /** The pure decisions for a placement against a lot and its ceiling. No effects. */
  private evaluate(
    input: BidAmountGuardInput,
    lot: BidAmountLot,
    ceiling: string,
  ): { ceilingAction: CeilingAction; plan: ConfirmationPlan } {
    const channel = bidAmountChannel(input);
    const committed = numberToMoneyString(committedAmount(input));
    const claims: LargeBidConfirmationClaims = {
      userId:
        isStaffBidChannel(channel) && input.placement?.clerkUserId
          ? input.placement.clerkUserId
          : input.placedByUserId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      lotId: input.lotId,
      channel,
      amountMinor: parseMoneyToMinorUnits(committed),
    };
    const factsResult = bidAmountFactsFor({ lot, committed, ceiling });
    if (!factsResult.ok) {
      throw new BidError(
        "This lot cannot take bids online because its estimate is not in pounds.",
        400,
        "lot_estimate_currency_unsupported",
      );
    }
    const { facts } = factsResult;
    const decision = decideBidAmount(facts);
    const absenteeReplay = input.absenteeReplay === true;
    const ceilingAction = decideCeilingStage(decision, { absenteeReplay });
    const reference = bidReference(facts);
    const referenceMinor = parseMoneyToMinorUnits(reference.amount);
    const multiple =
      referenceMinor > 0n ? Math.round(Number(claims.amountMinor) / Number(referenceMinor)) : null;
    const action = decideConfirmStage({
      decision,
      mode: this.deps.mode,
      evidence: this.evidenceFor(input.largeBidConfirmation, claims),
      absenteeReplay,
      lot,
      committed,
    });
    return {
      ceilingAction,
      plan: {
        action,
        lotId: input.lotId,
        channel,
        claims,
        bidderUserId: input.placedByUserId,
        multiple,
      },
    };
  }

  private evidenceFor(
    token: string | undefined,
    claims: LargeBidConfirmationClaims,
  ): ConfirmationEvidence {
    if (!token || !this.deps.tokens) return { kind: "none" };
    const verdict = this.deps.tokens.verify(token, claims);
    return verdict.ok
      ? { kind: "valid", tokenId: verdict.tokenId }
      : { kind: "invalid", reason: verdict.reason };
  }

  /** The 409 that asks the bidder to confirm: the amount, what it was measured against, a fresh token. */
  private confirmationRefusal(
    plan: ConfirmationPlan,
    action: Extract<ConfirmAction, { type: "require_confirmation" }>,
  ): BidError {
    if (!this.deps.tokens) {
      return new BidError(
        "Large bids cannot be confirmed right now. Please try again shortly.",
        503,
        "large_bid_confirmation_unavailable",
      );
    }
    const issued = this.deps.tokens.issue(plan.claims);
    const details = {
      amount: minorUnitsToMoneyString(plan.claims.amountMinor),
      reference: action.large.reference,
      referenceKind: action.large.referenceKind,
      factor: action.large.factor,
      confirmationToken: issued.token,
      expiresAt: issued.expiresAt.toISOString(),
    };
    return action.rejected
      ? new BidError(
          "This confirmation has timed out or does not match. Check the amount and confirm it again.",
          409,
          "large_bid_confirmation_invalid",
          details,
        )
      : new BidError(
          "This amount is far above what the lot is expected to make. Confirm it to continue.",
          409,
          "large_bid_confirmation_required",
          details,
        );
  }

  private observe(
    outcome: BidAmountGuardOutcome,
    plan: ConfirmationPlan,
    rejection?: LargeBidConfirmationRejection,
  ): void {
    try {
      this.deps.observer.record({
        outcome,
        channel: plan.channel,
        lotId: plan.lotId,
        multiple: plan.multiple,
        rejection,
      });
    } catch {
      /* counting never changes a bid's answer */
    }
  }

  private async recordConfirmed(
    tx: Database,
    plan: ConfirmationPlan,
    large: LargeDecision,
  ): Promise<void> {
    const { claims } = plan;
    await this.deps.domainEventSink?.withTx(tx).publish({
      aggregateType: "lot",
      aggregateId: plan.lotId,
      eventType: "bid.large_bid_confirmed",
      payload: {
        channel: plan.channel,
        amount: minorUnitsToMoneyString(claims.amountMinor),
        reference: large.reference,
        reference_kind: large.referenceKind,
        lot_id: plan.lotId,
        // On a staff channel the clerk confirmed, for the bidder on the line or in the room.
        ...(isStaffBidChannel(plan.channel)
          ? { clerk_user_id: claims.userId, bidder_user_id: plan.bidderUserId }
          : {}),
      },
      actorUserId: claims.userId,
      actingLegalEntityId: claims.buyerLegalEntityId,
      schemaVersion: 1,
    });
  }

  private async recordCapped(
    tx: Database,
    input: BidAmountGuardInput,
    plan: ConfirmationPlan,
    capped: Extract<CeilingAction, { type: "cap_maximum" }>,
  ): Promise<void> {
    await this.deps.domainEventSink?.withTx(tx).publish({
      aggregateType: "lot",
      aggregateId: plan.lotId,
      eventType: "bid.amount_capped_at_ceiling",
      payload: {
        channel: plan.channel,
        amount: minorUnitsToMoneyString(plan.claims.amountMinor),
        ceiling: capped.ceiling,
        lot_id: plan.lotId,
        bidder_user_id: input.placedByUserId,
      },
      actorUserId: null,
      actingLegalEntityId: input.buyerLegalEntityId,
      schemaVersion: 1,
    });
  }
}

/** The 400 for an amount above the ceiling, or a lot whose next bid already is. */
export function ceilingRefusal(decision: CeilingDecision): BidError {
  if (decision.kind === "lot_at_ceiling") {
    return new BidError("This lot has reached its online bidding limit.", 400, "lot_at_ceiling", {
      ceiling: decision.ceiling,
    });
  }
  return new BidError(
    "This amount is above the bid ceiling for this lot.",
    400,
    "bid_above_ceiling",
    {
      ceiling: decision.ceiling,
      ...(decision.maxAllowed ? { maxAllowed: decision.maxAllowed } : {}),
    },
  );
}
