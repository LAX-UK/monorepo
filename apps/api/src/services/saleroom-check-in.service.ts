import type {
  CheckInCandidateRow,
  ISaleroomCheckInRepository,
} from "@auction/persistence/interfaces";
import {
  CheckInBidLimitLockedError,
  PaddleTakenError,
  RegistrationNotCheckInEligibleError,
} from "@auction/persistence/interfaces";
import { type Result, err, ok } from "neverthrow";
import { Counter } from "prom-client";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type {
  ISaleroomCheckInService,
  SaleroomCheckInServiceError,
  SaleroomCheckInSuccess,
} from "./interfaces/saleroom-check-in-service.js";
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
      result = await this.repo.checkInWithPaddle({
        saleId: input.saleId,
        userId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        decidedByUserId: input.decidedByUserId,
        assignPaddle: input.assignPaddle !== false,
        ...(bidLimitStr !== undefined ? { bidLimit: bidLimitStr } : {}),
        ...(laxNotes !== undefined ? { laxNotes } : {}),
        requestedPaddleNumber: input.paddleNumber ?? null,
      });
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
      if (e instanceof CheckInBidLimitLockedError) {
        saleroomCheckInTotal.inc({ outcome: "bid_limit_locked" });
        return this.serviceErr(e.message, 409, e.code);
      }
      throw e;
    }

    // A check-in that approves a registration is a staff decision: record it with the actor, the
    // same event the registrations screen publishes, so the audit trail and the person's notice
    // do not depend on which screen staff used.
    if (result.previousStatus !== "approved") {
      await this.events.publish({
        aggregateType: "sale_registration",
        aggregateId: result.registrationId,
        eventType: "sale_registration.decided",
        payload: {
          saleId: input.saleId,
          userId: input.userId,
          buyerLegalEntityId: input.buyerLegalEntityId,
          decision: "approved",
          bidLimit: result.bidLimit,
          source: "saleroom_check_in",
        },
        actorUserId: input.decidedByUserId,
        actingLegalEntityId: null,
        schemaVersion: 1,
        producer: "apps/api",
      });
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
