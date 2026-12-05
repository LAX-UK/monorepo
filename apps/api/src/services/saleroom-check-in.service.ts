import type {
  CheckInCandidateRow,
  ISaleroomCheckInRepository,
} from "@auction/persistence/interfaces";
import {
  CheckInBidLimitLockedError,
  PaddleTakenError,
  RegistrationNotCheckInEligibleError,
  SalePaddleExhaustedError,
} from "@auction/persistence/interfaces";
import type { DomainEventConnection } from "@auction/persistence/lib";
import { type Result, err, ok } from "neverthrow";
import { Counter } from "prom-client";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type {
  ISaleroomCheckInService,
  SaleroomCheckInServiceError,
  SaleroomCheckInSuccess,
} from "./interfaces/saleroom-check-in-service.js";
import { publishPaddleAssigned } from "./paddle-events.js";
import type { PaddleService } from "./paddle.service.js";
import type { SaleroomCheckInEligibilityValidator } from "./saleroom-check-in-eligibility.validator.js";

export const saleroomCheckInTotal = new Counter({
  name: "saleroom_check_in_total",
  help: "Staff saleroom check-in attempts",
  labelNames: ["outcome"] as const,
});

function toBidLimitString(n: number | undefined): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  return n.toFixed(2);
}

function prefixStaffNotes(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return "[staff_check_in]";
  if (trimmed.startsWith("[staff_check_in]")) return trimmed;
  return `[staff_check_in] ${trimmed}`;
}

export class SaleroomCheckInService implements ISaleroomCheckInService {
  constructor(
    private readonly repo: ISaleroomCheckInRepository,
    private readonly eligibility: SaleroomCheckInEligibilityValidator,
    private readonly paddleService: PaddleService,
    private readonly events: IDomainEventSink,
  ) {}

  private serviceErr(
    message: string,
    status: number,
    code?: string,
  ): Result<never, SaleroomCheckInServiceError> {
    return err({ message, status, ...(code ? { code } : {}) });
  }

  /**
   * A check-in that approves a registration is a staff decision: record it with the actor, the
   * same event the registrations screen publishes, so the audit trail and the person's notice do
   * not depend on which screen staff used. A limit that staff set while creating the registration
   * is audited the way the bid-limit screen audits it.
   */
  private async recordDecision(
    tx: DomainEventConnection,
    input: { saleId: string; userId: string; buyerLegalEntityId: string; decidedByUserId: string },
    result: Awaited<ReturnType<ISaleroomCheckInRepository["checkInWithPaddle"]>>,
  ): Promise<void> {
    const events = this.events.withTx(tx);
    const base = {
      aggregateType: "sale_registration",
      aggregateId: result.registrationId,
      actorUserId: input.decidedByUserId,
      actingLegalEntityId: null,
      schemaVersion: 1,
      producer: "apps/api",
    } as const;
    const ids = {
      saleId: input.saleId,
      userId: input.userId,
      buyerLegalEntityId: input.buyerLegalEntityId,
    };
    if (result.previousStatus !== "approved") {
      await events.publish({
        ...base,
        eventType: "sale_registration.decided",
        payload: {
          ...ids,
          decision: "approved",
          bidLimit: result.bidLimit,
          paddleNumber: result.paddleNumber,
          source: "saleroom_check_in",
        },
      });
    }
    const limitSet =
      result.limitSetAtDesk ??
      (result.previousStatus === null && result.bidLimit != null
        ? { previousLimit: null, limit: result.bidLimit }
        : null);
    if (limitSet) {
      await events.publish({
        ...base,
        eventType: "sale_registration.bid_limit_changed",
        payload: {
          ...ids,
          previousLimit: limitSet.previousLimit,
          limit: limitSet.limit,
          source: "saleroom_check_in",
        },
      });
    }
    if (result.paddleNumber != null && result.paddleNumber !== result.previousPaddleNumber) {
      await publishPaddleAssigned(events, {
        ...ids,
        registrationId: result.registrationId,
        paddleNumber: result.paddleNumber,
        previousPaddleNumber: result.previousPaddleNumber,
        trigger: "check_in",
        actorUserId: input.decidedByUserId,
      });
    }
  }

  async searchCandidates(input: { saleId: string; q: string }): Promise<CheckInCandidateRow[]> {
    const q = input.q.trim();
    if (q.length < 2) return [];
    return this.repo.searchCandidates(input.saleId, q, 10);
  }

  async checkInBidder(input: {
    saleId: string;
    userId: string;
    buyerLegalEntityId: string;
    decidedByUserId: string;
    assignPaddle?: boolean;
    bidLimit?: number | undefined;
    paddleNumber?: number | undefined;
    laxNotes?: string | undefined;
  }): Promise<Result<SaleroomCheckInSuccess, SaleroomCheckInServiceError>> {
    const validation = await this.eligibility.validate(input);
    if (validation.isErr()) {
      const code = validation.error.code;
      if (code) saleroomCheckInTotal.inc({ outcome: code });
      return err(validation.error);
    }

    const bidLimitStr =
      input.bidLimit != null && Number.isFinite(input.bidLimit) && input.bidLimit > 0
        ? (toBidLimitString(input.bidLimit) ?? undefined)
        : undefined;
    const laxNotes =
      input.laxNotes != null && input.laxNotes.trim() !== ""
        ? prefixStaffNotes(input.laxNotes)
        : undefined;

    let result: Awaited<ReturnType<ISaleroomCheckInRepository["checkInWithPaddle"]>>;
    try {
      result = await this.repo.checkInWithPaddle(
        {
          saleId: input.saleId,
          userId: input.userId,
          buyerLegalEntityId: input.buyerLegalEntityId,
          decidedByUserId: input.decidedByUserId,
          assignPaddle: input.assignPaddle !== false,
          ...(bidLimitStr !== undefined ? { bidLimit: bidLimitStr } : {}),
          ...(laxNotes !== undefined ? { laxNotes } : {}),
          requestedPaddleNumber: input.paddleNumber ?? null,
        },
        // The decision and the limit audit are written in the check-in transaction, so a failed
        // write leaves the registration as it was, and a retry records the decision.
        (tx, written) => this.recordDecision(tx, input, written),
      );
    } catch (e) {
      if (e instanceof PaddleTakenError) {
        saleroomCheckInTotal.inc({ outcome: "paddle_taken" });
        return this.serviceErr(e.message, 409, e.code);
      }
      if (e instanceof RegistrationNotCheckInEligibleError) {
        saleroomCheckInTotal.inc({ outcome: "registration_not_eligible" });
        return this.serviceErr(
          "This registration was not approved for the sale, so it cannot be checked in",
          409,
          e.code,
        );
      }
      if (e instanceof SalePaddleExhaustedError) {
        saleroomCheckInTotal.inc({ outcome: "paddles_exhausted" });
        return this.serviceErr(e.message, 409, e.code);
      }
      if (e instanceof CheckInBidLimitLockedError) {
        saleroomCheckInTotal.inc({ outcome: "bid_limit_locked" });
        return this.serviceErr(e.message, 409, e.code);
      }
      throw e;
    }

    await this.paddleService.invalidateRosterCache(input.saleId);

    saleroomCheckInTotal.inc({ outcome: "ok" });
    console.info(
      JSON.stringify({
        action: "saleroom_check_in",
        saleId: input.saleId,
        userId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        registrationId: result.registrationId,
        paddleNumber: result.paddleNumber,
        actorUserId: input.decidedByUserId,
        outcome: "ok",
      }),
    );

    return ok({
      registrationId: result.registrationId,
      paddleNumber: result.paddleNumber,
      checkedInAt: result.checkedInAt,
      ...(result.bidLimit != null ? { bidLimit: result.bidLimit } : {}),
    });
  }
}
