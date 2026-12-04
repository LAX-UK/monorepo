import { type IBidAuthority, bidAuthorityError } from "@auction/bidding-runtime";
import { buyerEntityCanBid, organisationBidRefusalMessage } from "@auction/domain";
import type { ILegalEntityRepository, IPaddleRepository } from "@auction/persistence/interfaces";
import type { ILotRepository } from "@auction/persistence/interfaces";
import {
  SalePaddleExhaustedError,
  SalePaddleRegistrationNotFoundError,
  SalePaddleTakenError,
} from "@auction/persistence/interfaces";
import {
  PADDLE_NUMBER_MAX,
  PADDLE_NUMBER_MIN,
  PADDLE_NUMBER_RANGE_MESSAGE,
} from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { Counter, Histogram } from "prom-client";
import { BidError } from "../lib/errors.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { ICacheProvider } from "./interfaces/cache.js";
import { publishCheckInUndone, publishPaddleAssigned } from "./paddle-events.js";

const ROSTER_CACHE_TTL_SEC = 5;

export const paddleAssignmentTotal = new Counter({
  name: "paddle_assignment_total",
  help: "Paddle assignment attempts",
  labelNames: ["outcome"] as const,
});

export const paddleAssignmentConflictTotal = new Counter({
  name: "paddle_assignment_conflict_total",
  help: "Paddle number conflicts (409)",
});

export const paddleBidPlacedTotal = new Counter({
  name: "paddle_bid_placed_total",
  help: "Saleroom paddle bids placed by clerks",
  labelNames: ["outcome"] as const,
});

export const clerkBidPlacementDurationMs = new Histogram({
  name: "clerk_bid_placement_duration_ms",
  help: "Clerk paddle bid placement latency",
  buckets: [25, 50, 100, 250, 500, 1000, 2500],
});

export type PaddleServiceError = {
  message: string;
  status: number;
  code?: string;
};

export type PaddleRosterEntry = {
  paddleNumber: number;
  userId: string;
  displayName: string;
  bidLimit: string | null;
  hasActiveSelfServiceSession: boolean;
};

/** The number a change gave, and the one it replaced (null when the bidder held none). */
export type PaddleChangeOutcome = {
  paddleNumber: number;
  previousPaddleNumber: number | null;
};

export type PaddleBidResolution = {
  userId: string;
  buyerLegalEntityId: string;
  registrationId: string;
};

export class PaddleService {
  constructor(
    private readonly repo: IPaddleRepository,
    private readonly lotRepo: ILotRepository,
    private readonly cache: ICacheProvider | null,
    private readonly bidAuthority: IBidAuthority,
    private readonly legalEntityRepository: ILegalEntityRepository,
    private readonly events: IDomainEventSink,
    private readonly hasActiveSelfServiceSession?: (
      saleId: string,
      userId: string,
    ) => Promise<boolean>,
  ) {}

  private err(message: string, status: number, code?: string): Result<never, PaddleServiceError> {
    return err({ message, status, ...(code ? { code } : {}) });
  }

  /**
   * Gives an approved bidder a different paddle: the number staff typed, or the next one never
   * used in the sale. Whether the bidder has arrived does not change. The number given up is not
   * used again in this sale.
   */
  async changePaddle(input: {
    saleId: string;
    registrationId: string;
    paddleNumber?: number;
    clerkUserId: string;
  }): Promise<Result<PaddleChangeOutcome, PaddleServiceError>> {
    const reg = await this.repo.findRegistrationById(input.saleId, input.registrationId);
    if (!reg) return this.err("Registration not found", 404);
    if (reg.status !== "approved") {
      return this.err("Only approved registrations can receive a paddle", 400, "not_approved");
    }
    if (reg.kycStatus !== "approved") {
      return this.err(
        "Complete identity verification before paddle assignment",
        402,
        "kyc_required",
      );
    }
    const entity = await this.legalEntityRepository.findById(reg.buyerLegalEntityId);
    if (!entity) return this.err("Legal entity not found", 404);
    if (!buyerEntityCanBid(entity.status)) {
      return this.err(
        organisationBidRefusalMessage(entity.status) ?? "Legal entity is not authorised to bid",
        403,
        "entity_not_authorised",
      );
    }
    const authority = await this.bidAuthority.resolve({
      userId: reg.userId,
      legalEntityId: reg.buyerLegalEntityId,
      saleId: input.saleId,
    });
    if (!authority.allowed) {
      const { message, status, code } = bidAuthorityError(authority.reason);
      return this.err(message, status, code);
    }

    const requested = input.paddleNumber ?? null;
    if (
      requested != null &&
      (!Number.isInteger(requested) ||
        requested < PADDLE_NUMBER_MIN ||
        requested > PADDLE_NUMBER_MAX)
    ) {
      return this.err(PADDLE_NUMBER_RANGE_MESSAGE, 400, "invalid_paddle");
    }

    try {
      const change = await this.repo.changePaddle(
        { saleId: input.saleId, registrationId: reg.id, requestedPaddleNumber: requested },
        // Recorded in the transaction that wrote the number, so neither is saved without the other.
        async (tx, written) => {
          if (written.outcome === "kept") return;
          await publishPaddleAssigned(this.events.withTx(tx), {
            saleId: input.saleId,
            registrationId: reg.id,
            userId: reg.userId,
            buyerLegalEntityId: reg.buyerLegalEntityId,
            paddleNumber: written.paddleNumber,
            previousPaddleNumber: written.previousPaddleNumber,
            trigger: "staff_change",
            actorUserId: input.clerkUserId,
          });
        },
      );
      await this.invalidateRosterCache(input.saleId);
      paddleAssignmentTotal.inc({ outcome: "ok" });
      console.info(
        JSON.stringify({
          action: "paddle_changed",
          saleId: input.saleId,
          registrationId: reg.id,
          paddleNumber: change.paddleNumber,
          previousPaddleNumber: change.previousPaddleNumber,
          clerkUserId: input.clerkUserId,
          outcome: change.outcome,
        }),
      );
      return ok({
        paddleNumber: change.paddleNumber,
        previousPaddleNumber: change.previousPaddleNumber,
      });
    } catch (e) {
      if (e instanceof SalePaddleTakenError) {
        paddleAssignmentConflictTotal.inc();
        paddleAssignmentTotal.inc({ outcome: "conflict" });
        return this.err("Paddle number is already assigned in this sale", 409, "paddle_taken");
      }
      if (e instanceof SalePaddleRegistrationNotFoundError) {
        return this.err(e.message, 404, e.code);
      }
      if (e instanceof SalePaddleExhaustedError) {
        paddleAssignmentTotal.inc({ outcome: "exhausted" });
        return this.err(e.message, 409, e.code);
      }
      throw e;
    }
  }

  /**
   * Marks a checked-in bidder as not arrived. They keep their paddle, so the number still means
   * them in the room and in the bid history. Repeating it for a bidder who has not arrived does
   * nothing.
   */
  async undoCheckIn(input: {
    saleId: string;
    registrationId: string;
    clerkUserId: string;
  }): Promise<Result<void, PaddleServiceError>> {
    const reg = await this.repo.findRegistrationById(input.saleId, input.registrationId);
    if (!reg) return this.err("Registration not found", 404);
    const undone = await this.repo.undoCheckIn(
      { saleId: input.saleId, registrationId: reg.id },
      (tx, written) =>
        publishCheckInUndone(this.events.withTx(tx), {
          saleId: written.saleId,
          registrationId: written.registrationId,
          userId: written.userId,
          buyerLegalEntityId: written.buyerLegalEntityId,
          paddleNumber: written.paddleNumber,
          actorUserId: input.clerkUserId,
        }),
    );
    await this.invalidateRosterCache(input.saleId);
    console.info(
      JSON.stringify({
        action: "check_in_undone",
        saleId: input.saleId,
        registrationId: reg.id,
        clerkUserId: input.clerkUserId,
        outcome: undone ? "ok" : "not_checked_in",
      }),
    );
    return ok(undefined);
  }

  async listSaleRoster(saleId: string): Promise<PaddleRosterEntry[]> {
    const cacheKey = `paddle:roster:${saleId}`;
    if (this.cache) {
      const cached = await this.cache.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as PaddleRosterEntry[];
      }
    }
    const rows = await this.repo.listRosterForSale(saleId);
    const roster: PaddleRosterEntry[] = [];
    for (const row of rows) {
      const hasSession = this.hasActiveSelfServiceSession
        ? await this.hasActiveSelfServiceSession(saleId, row.userId)
        : false;
      roster.push({
        paddleNumber: row.paddleNumber,
        userId: row.userId,
        displayName: row.userName ?? row.userEmail ?? row.userId,
        bidLimit: row.bidLimit,
        hasActiveSelfServiceSession: hasSession,
      });
    }
    if (this.cache) {
      await this.cache.set(cacheKey, JSON.stringify(roster), ROSTER_CACHE_TTL_SEC);
    }
    return roster;
  }

  async assertPaddleAllowsBid(input: {
    saleId: string;
    paddleNumber: number;
    lotId: string;
  }): Promise<Result<PaddleBidResolution, BidError>> {
    const started = Date.now();
    const lotRow = await this.lotRepo.findById(input.lotId);
    if (!lotRow?.saleId || lotRow.saleId !== input.saleId) {
      return err(new BidError("Lot does not belong to this sale", 400));
    }

    const row = await this.repo.findBySaleAndPaddle(input.saleId, input.paddleNumber);
    if (!row) {
      return err(new BidError("Paddle not found for this sale", 404, "paddle_not_found"));
    }
    if (row.checkedInAt == null) {
      return err(
        new BidError(
          `Paddle ${input.paddleNumber} isn't checked in to the room. Check them in at the desk first.`,
          409,
          "paddle_not_checked_in",
        ),
      );
    }
    if (row.kycStatus !== "approved") {
      return err(
        new BidError("Complete identity verification before bidding", 402, "kyc_required"),
      );
    }

    clerkBidPlacementDurationMs.observe(Date.now() - started);
    return ok({
      userId: row.userId,
      buyerLegalEntityId: row.buyerLegalEntityId,
      registrationId: row.registrationId,
    });
  }

  /** Invalidate the cached paddle roster for a sale. Public so other flows
   * that mutate paddles (e.g. staff saleroom check-in) can keep it consistent. */
  async invalidateRosterCache(saleId: string): Promise<void> {
    if (this.cache) {
      await this.cache.del(`paddle:roster:${saleId}`);
    }
  }
}
