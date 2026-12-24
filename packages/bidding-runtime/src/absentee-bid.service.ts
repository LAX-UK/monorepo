import { randomUUID } from "node:crypto";
import type { Database } from "@auction/db";
import {
  type BidAuthorityDecision,
  PLACE_BID_ERROR_CODES,
  buyerEntityCanBid,
  isBiddingClosedStatus,
  organisationBidRefusalMessage,
} from "@auction/domain";
import type {
  IAbsenteeBidRepository,
  ISaleModeLookup,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ILotRepository } from "@auction/persistence/interfaces";
import type { IBidRepository } from "@auction/persistence/interfaces";
import type { Bid, LegalEntityMemberRole, Lot } from "@auction/types";
import { saleModeAllowsBidding } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { BidError } from "./bid-error.js";
import type { BidAmountLot } from "./bid/bid-amount-facts.js";
import type {
  BidAmountAssessment,
  BidAmountGuardInput,
  IBidAmountGuard,
} from "./bid/bid-amount-guard.js";
import { bidAuthorityError } from "./bid/bid-authority-error.js";
import type { IBidAuthority } from "./bid/bid-authority.service.js";
import type { IBidderSuspensionGate } from "./bid/bidder-suspension.gate.js";
import { type IBiddingLimitGate, PerLotBiddingLimitGate } from "./bid/bidding-limit.gate.js";
import type { IBidIdentityEligibilityGate } from "./bid/identity-bid-eligibility.gate.js";
import { type ISalePaddleEnsurer, NO_SALE_PADDLE_ENSURER } from "./bid/sale-paddle-ensurer.js";
import type { SaleRegistrationBidGate } from "./bid/sale-registration-bid.gate.js";
import { isPgUniqueViolation } from "./pg-unique-violation.js";
import type {
  AbsenteeBidServiceError,
  IAbsenteeBidService,
  IBidPlacer,
  ScheduledMaximumResult,
} from "./ports.js";

export const ABSENTEE_EXECUTING_LEASE_MS = 15 * 60 * 1000;

function minIncrementAmount(lot: Lot): number {
  const n = Number.parseFloat(lot.minBidIncrement);
  return Number.isFinite(n) && n > 0 ? n : 0.01;
}

function bidErrorToServiceError(error: BidError): AbsenteeBidServiceError {
  const { message, status, code, details } = error;
  return { message, status, ...(code ? { code } : {}), ...(details ? { details } : {}) };
}

const LOT_OPENED = Symbol("lot_opened");

/** Refusal code for a maximum left on an in-room sale once the sale has started. */
export const ABSENTEE_CLOSED_CODE = PLACE_BID_ERROR_CODES.absentee_closed_sale_started;
export const ABSENTEE_CLOSED_MESSAGE = "Absentee bids closed when the sale started.";

type BookingInput = {
  userId: string;
  lotId: string;
  buyerLegalEntityId: string;
  maxAmount: number;
  /** The confirmation token a bidder sends back after a large maximum was flagged. */
  largeBidConfirmation?: string | undefined;
};

/** A booked maximum is checked as an absentee bid: its maximum is what it commits the bidder to. */
function absenteeGuardInput(input: BookingInput): BidAmountGuardInput {
  return {
    placedByUserId: input.userId,
    buyerLegalEntityId: input.buyerLegalEntityId,
    lotId: input.lotId,
    amount: input.maxAmount,
    maxAutoBidAmount: input.maxAmount,
    amountChannel: "absentee",
    ...(input.largeBidConfirmation ? { largeBidConfirmation: input.largeBidConfirmation } : {}),
  };
}

export function absenteePlacementKey(absenteeBidId: string): string {
  return `absentee:${absenteeBidId}`;
}

export class AbsenteeBidService implements IAbsenteeBidService {
  constructor(
    private readonly absenteeBidRepo: IAbsenteeBidRepository,
    private readonly bidPlacer: IBidPlacer,
    private readonly lotRepo: ILotRepository,
    private readonly legalEntityRepository: ILegalEntityRepository,
    private readonly bidRepo: IBidRepository | null,
    private readonly identityEligibilityGate: IBidIdentityEligibilityGate | null,
    private readonly bidAuthority: IBidAuthority,
    private readonly biddingLimitGate: IBiddingLimitGate = new PerLotBiddingLimitGate(),
    /** When set, a maximum on a lot in a sale needs the sale registration a live bid needs. */
    private readonly saleRegistrationGate: Pick<
      SaleRegistrationBidGate,
      "assertCanBid"
    > | null = null,
    /** Refuses a suspended account up front, on staff-entered and member-entered maximums alike. */
    private readonly suspensionGate: IBidderSuspensionGate | null = null,
    /** When set, the limit check that decides a booking runs locked, in the booking's transaction. */
    private readonly transactionRunner: ITransactionRunner | null = null,
    /**
     * When set, a sale that takes no web bids (in-room only) accepts a maximum only while its lot
     * is still waiting for the sale to start; later the clerk owns every bid in the room.
     */
    private readonly saleModeLookup: ISaleModeLookup | null = null,
    private readonly now: () => Date = () => new Date(),
    /**
     * Schedules the bidder's sale paddle once the booking is saved. Left out where the paddle must
     * already exist (the worker replays bookings made earlier through the API).
     */
    private readonly paddles: ISalePaddleEnsurer = NO_SALE_PADDLE_ENSURER,
    /**
     * The ceiling and the large-bid confirmation. A maximum on a lot that has not opened is
     * checked when it is booked, in the booking's transaction; the confirmation is stored on the
     * row. At replay the placement re-checks the ceiling only.
     */
    private readonly amountGuard: IBidAmountGuard | null = null,
  ) {}

  /** Once a booking is saved the bidder is committed: their paddle is scheduled, never awaited. */
  private schedulePaddle(
    input: { userId: string; lotId: string; buyerLegalEntityId: string },
    saleId: string | null,
  ): void {
    this.paddles.ensure({
      userId: input.userId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      lotId: input.lotId,
      saleId,
    });
  }

  /** In-room-only sales have no web bidding: a maximum is parked before the start, never placed live. */
  private async inRoomSale(lotId: string): Promise<boolean> {
    if (!this.saleModeLookup) return false;
    const mode = await this.saleModeLookup.findSaleModeForLot(lotId);
    return mode !== null && !saleModeAllowsBidding(mode);
  }

  private static closedWhenSaleStarted(): AbsenteeBidServiceError {
    return { message: ABSENTEE_CLOSED_MESSAGE, status: 409, code: ABSENTEE_CLOSED_CODE };
  }

  /**
   * Books a maximum on a lot that has not opened. The booking transaction takes the lot lock
   * first, then the organisation's limit lock, the same order the bid pipeline uses, so a booking
   * and a bid replayed at opening cannot wait on each other. The limits are checked again once
   * both are held, so two maximums booked together cannot both pass and together go past a limit.
   * Without a runner only the earlier check applies. `lot_opened` means the lot opened before the
   * lock was taken: nothing is booked and the caller places the maximum on the open lot instead.
   */
  private async bookWithinLimits<T>(
    input: BookingInput,
    saleId: string | null,
    authority: BidAuthorityDecision,
    book: (conn?: Database, largeConfirmedAt?: Date | null) => Promise<T>,
  ): Promise<Result<T | typeof LOT_OPENED, AbsenteeBidServiceError>> {
    const runner = this.transactionRunner;
    if (!runner) {
      // Without a runner the in-transaction guard cannot run: fail closed rather than book unchecked.
      if (this.amountGuard) {
        return err(
          bidErrorToServiceError(new BidError("Absentee bids cannot be booked right now.", 503)),
        );
      }
      return ok(await book());
    }
    try {
      const assessed: { current?: BidAmountAssessment | null } = {};
      const booked = await this.lockAndBook(runner, input, saleId, authority, book, assessed);
      // Committed: only now are `confirmed` and `capped_ceiling` counted.
      this.amountGuard?.recordCommitted(assessed.current);
      return ok(booked);
    } catch (e) {
      if (e instanceof BidError) return err(bidErrorToServiceError(e));
      throw e;
    }
  }

  private lockAndBook<T>(
    runner: ITransactionRunner,
    input: BookingInput,
    saleId: string | null,
    authority: BidAuthorityDecision,
    book: (conn?: Database, largeConfirmedAt?: Date | null) => Promise<T>,
    assessed: { current?: BidAmountAssessment | null },
  ): Promise<T | typeof LOT_OPENED> {
    return runner.runInTransaction(async (tx) => {
      const conn = tx as unknown as Database;
      const lockedLot = await this.absenteeBidRepo.lockScheduledLot(input.lotId, conn);
      if (!lockedLot) return LOT_OPENED;
      // The same order as a bid: the ceiling, then the limits, then the large-bid confirmation.
      const assessment = await this.assessAmount(conn, input, lockedLot);
      assessed.current = assessment;
      const limits = await this.biddingLimitGate.checkInTransaction(conn, {
        legalEntityId: input.buyerLegalEntityId,
        placedByUserId: input.userId,
        lotId: input.lotId,
        saleId,
        amount: input.maxAmount,
        authority,
      });
      if (limits.isErr()) throw limits.error;
      const confirmed =
        assessment && this.amountGuard
          ? await this.amountGuard.confirmInTransaction(conn, assessment)
          : false;
      return book(conn, confirmed ? this.now() : null);
    });
  }

  /** Stage one of the amount guard for a maximum being booked, with the lot locked. */
  private async assessAmount(conn: Database, input: BookingInput, lot: BidAmountLot) {
    if (!this.amountGuard) return null;
    return this.amountGuard.assessInTransaction(conn, absenteeGuardInput(input), lot);
  }

  private async reconcileStaleExecutingLeases(cutoff: Date): Promise<void> {
    if (!this.bidRepo) {
      await this.absenteeBidRepo.expireStaleExecutingLeases(cutoff);
      return;
    }
    const stale = await this.absenteeBidRepo.listStaleExecuting(cutoff);
    for (const row of stale) {
      const existing = await this.bidRepo.findByInternalPlacementKey(absenteePlacementKey(row.id));
      if (existing) {
        await this.absenteeBidRepo.markExecuted(row.id, existing.id);
      } else if (await this.canStillBeBid(row.lotId)) {
        // Claimed, then the process stopped before the bid: back in the queue for the next
        // replay. The placement key keeps a second attempt from bidding twice.
        const released = await this.absenteeBidRepo.returnToScheduled(row.id);
        if (!released) await this.absenteeBidRepo.markLost(row.id, "executing_lease_expired");
      } else {
        await this.absenteeBidRepo.markLost(row.id, "executing_lease_expired");
      }
    }
  }

  /** A maximum can only still be bid on a lot that is open and has not reached its end. */
  private async canStillBeBid(lotId: string): Promise<boolean> {
    const lotRow = await this.lotRepo.findById(lotId);
    return lotRow?.status === "active" && lotRow.endTime.getTime() > Date.now();
  }

  /** A suspended account's maximum is void, not outbid; every other refusal stays a loss. */
  private async settleRefused(
    id: string,
    error: { code?: string | undefined; message: string },
  ): Promise<void> {
    if (error.code === "account_suspended") {
      await this.absenteeBidRepo.markVoided(id, "account_suspended");
      return;
    }
    await this.absenteeBidRepo.markLost(id, error.code ?? error.message);
  }

  async schedule(input: {
    userId: string;
    lotId: string;
    buyerLegalEntityId: string;
    /** The acting member's role on the account; decides whether the sale needs a registration. */
    memberRole?: LegalEntityMemberRole | undefined;
    maxAmount: number;
    idempotencyKey?: string | undefined;
    /** The confirmation token sent back after a large maximum was flagged. */
    largeBidConfirmation?: string | undefined;
  }): Promise<Result<ScheduledMaximumResult, AbsenteeBidServiceError>> {
    const lotRow = await this.lotRepo.findById(input.lotId);
    if (!lotRow) {
      return err({ message: "Lot not found", status: 404 });
    }
    if (lotRow.status !== "scheduled" && lotRow.status !== "active") {
      return err({
        message: "Absentee bids are only allowed on scheduled or live lots",
        status: 400,
        ...(isBiddingClosedStatus(lotRow.status) ? { code: "lot_closed" } : {}),
      });
    }
    if (await this.inRoomSale(input.lotId)) {
      const started = lotRow.startTime.getTime() <= this.now().getTime();
      if (lotRow.status !== "scheduled" || started)
        return err(AbsenteeBidService.closedWhenSaleStarted());
    }
    if (this.suspensionGate) {
      const suspension = await this.suspensionGate.assertCanBid(input.userId);
      if (suspension.isErr()) {
        return err({
          message: suspension.error.message,
          status: suspension.error.status,
          ...(suspension.error.code ? { code: suspension.error.code } : {}),
        });
      }
    }
    if (!this.identityEligibilityGate) {
      return err({
        message: "Identity eligibility gate is not configured",
        status: 503,
        code: "identity_gate_unconfigured",
      });
    }
    const identityResult = await this.identityEligibilityGate.assertSelfServiceEligible(
      input.userId,
      { amount: input.maxAmount, lotId: input.lotId },
    );
    if (identityResult.isErr()) {
      return err({
        message: identityResult.error.message,
        status: identityResult.error.status,
        ...(identityResult.error.code ? { code: identityResult.error.code } : {}),
      });
    }
    const entity = await this.legalEntityRepository.findById(input.buyerLegalEntityId);
    if (!entity) {
      return err({ message: "Buyer legal entity not found", status: 404 });
    }
    if (!buyerEntityCanBid(entity.status)) {
      return err({
        message:
          organisationBidRefusalMessage(entity.status) ??
          "Buyer legal entity is not authorised to bid",
        status: 403,
        code: "entity_not_authorised_to_bid",
      });
    }
    const authority = await this.bidAuthority.resolve({
      userId: input.userId,
      legalEntityId: input.buyerLegalEntityId,
      saleId: lotRow.saleId ?? null,
    });
    if (!authority.allowed) {
      const { message, status, code } = bidAuthorityError(authority.reason);
      return err({ message, status, ...(code ? { code } : {}) });
    }
    if (this.saleRegistrationGate && lotRow.saleId) {
      const registration = await this.saleRegistrationGate.assertCanBid({
        saleId: lotRow.saleId,
        placedByUserId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        memberRole: input.memberRole,
        effectiveAmount: input.maxAmount,
        operatorBypass: false,
      });
      if (registration.isErr()) {
        const { message, status, code, details } = registration.error;
        return err({ message, status, ...(code ? { code } : {}), ...(details ? { details } : {}) });
      }
    }
    const limits = await this.biddingLimitGate.check({
      legalEntityId: input.buyerLegalEntityId,
      placedByUserId: input.userId,
      lotId: input.lotId,
      saleId: lotRow.saleId ?? null,
      amount: input.maxAmount,
      authority,
    });
    if (limits.isErr()) return err(bidErrorToServiceError(limits.error));

    // A lot that is already open has no opening to wait for, and replay only runs at opening: a
    // first maximum is placed now, as a live maximum through the normal bid pipeline (which
    // applies its own eligibility again), not parked as a scheduled row nobody would bid.
    if (lotRow.status === "active") {
      return this.placeOnOpenLot(input);
    }

    const early = await this.assertAmountBeforeBooking(input);
    if (early) return err(early);

    const booking = {
      lotId: input.lotId,
      userId: input.userId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      maxAmount: input.maxAmount.toFixed(2),
    };
    const saleId = lotRow.saleId ?? null;
    try {
      const booked = await this.bookWithinLimits(input, saleId, authority, (conn, confirmedAt) =>
        this.absenteeBidRepo.insertScheduled(
          { ...booking, ...(confirmedAt ? { largeConfirmedAt: confirmedAt } : {}) },
          conn,
        ),
      );
      if (booked.isErr()) return err(booked.error);
      if (booked.value === LOT_OPENED) return this.placeOnOpenLot(input);
      const row = booked.value;
      if (!row) {
        return err({
          message: "Could not schedule absentee bid",
          status: 500,
          code: "absentee_insert_failed",
        });
      }
      this.schedulePaddle(input, saleId);
      // The lot may have opened between the read and the insert; opening replay may already have
      // run, so a row parked on an open lot is bid now. Replay claims each row once.
      const after = await this.lotRepo.findById(input.lotId);
      if (after?.status === "active") await this.replayScheduledForLot(input.lotId);
      return ok({ id: row.id });
    } catch (e) {
      if (isPgUniqueViolation(e)) {
        // A second maximum on the same lot from the same account replaces the first, while the
        // lot has not opened. Once it is live (or opens meanwhile) the saleroom owns the maximum,
        // so it stays a refusal. The old amount is never edited: replay can only bid a row it
        // claims, and a replaced one is closed.
        if (lotRow.status === "scheduled") {
          const replaced = await this.bookWithinLimits(
            input,
            saleId,
            authority,
            (conn, confirmedAt) =>
              this.absenteeBidRepo.replaceScheduledAmount(
                { ...booking, ...(confirmedAt ? { largeConfirmedAt: confirmedAt } : {}) },
                conn,
              ),
          );
          if (replaced.isErr()) return err(replaced.error);
          if (replaced.value !== LOT_OPENED && replaced.value) {
            this.schedulePaddle(input, saleId);
            return ok({ id: replaced.value.id });
          }
        }
        return err({
          message: "An absentee bid is already scheduled for this lot",
          status: 409,
          code: "absentee_duplicate",
        });
      }
      return err({
        message: "Could not schedule absentee bid",
        status: 500,
        code: "absentee_insert_failed",
      });
    }
  }

  /** The early ceiling and confirmation check for a maximum about to be booked; nothing is used up. */
  private async assertAmountBeforeBooking(
    input: BookingInput,
  ): Promise<AbsenteeBidServiceError | null> {
    if (!this.amountGuard) return null;
    try {
      await this.amountGuard.assertBeforeTransaction(absenteeGuardInput(input));
      return null;
    } catch (e) {
      if (e instanceof BidError) return bidErrorToServiceError(e);
      throw e;
    }
  }

  /**
   * The first maximum on a lot that is open, placed as a live maximum through the bid pipeline.
   * The pipeline works the opening bid out under the lot lock, so a price that moves while the
   * gates run cannot refuse a valid maximum, and sealed or Dutch lots are refused there.
   * The result is the own outcome of the bidder, not whichever bid ended the placement.
   */
  private async placeOnOpenLot(input: {
    userId: string;
    lotId: string;
    buyerLegalEntityId: string;
    maxAmount: number;
    idempotencyKey?: string | undefined;
    largeBidConfirmation?: string | undefined;
  }): Promise<Result<ScheduledMaximumResult, AbsenteeBidServiceError>> {
    // The lot opened while the maximum was being booked: in the room it is no longer a web bid.
    if (await this.inRoomSale(input.lotId)) return err(AbsenteeBidService.closedWhenSaleStarted());
    const placementKey = `maximum:${input.userId}:${input.lotId}:${
      input.idempotencyKey?.trim() || randomUUID()
    }`;
    const placed = await this.bidPlacer.placeBid({
      placedByUserId: input.userId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      lotId: input.lotId,
      amount: input.maxAmount,
      maxAutoBidAmount: input.maxAmount,
      openingMaximum: true,
      internalPlacementKey: placementKey,
      amountChannel: "absentee",
      ...(input.largeBidConfirmation ? { largeBidConfirmation: input.largeBidConfirmation } : {}),
    });
    if (placed.isErr()) {
      const { message, status, code } = placed.error;
      const { details } = placed.error;
      return err({ message, status, ...(code ? { code } : {}), ...(details ? { details } : {}) });
    }
    return ok(await this.ownOutcome(placed.value, placementKey, input.buyerLegalEntityId));
  }

  /** Where the maximum left the bidder: the bid that ended the placement may be a rival answer. */
  private async ownOutcome(
    ended: Bid,
    placementKey: string,
    buyerLegalEntityId: string,
  ): Promise<ScheduledMaximumResult> {
    const own =
      ended.buyerLegalEntityId === buyerLegalEntityId
        ? ended
        : ((await this.bidRepo?.findByInternalPlacementKey(placementKey)) ?? null);
    const leading = ended.buyerLegalEntityId === buyerLegalEntityId && ended.isWinning;
    return {
      id: own?.id ?? ended.id,
      position: leading ? "leading" : "outbid",
      currentPrice: ended.amount,
    };
  }

  async expireStaleExecutingLeases(): Promise<void> {
    const cutoff = new Date(Date.now() - ABSENTEE_EXECUTING_LEASE_MS);
    await this.reconcileStaleExecutingLeases(cutoff);
  }

  async replayScheduledForLot(lotId: string): Promise<void> {
    await this.expireStaleExecutingLeases();

    const rows = await this.absenteeBidRepo.listScheduledForLot(lotId);

    let lotRow = await this.lotRepo.findById(lotId);
    if (!lotRow || lotRow.status !== "active") return;

    for (const row of rows) {
      const max = Number.parseFloat(String(row.maxAmount));
      if (!Number.isFinite(max)) {
        await this.absenteeBidRepo.markVoided(row.id, "invalid_max");
        continue;
      }

      lotRow = await this.lotRepo.findById(lotId);
      if (!lotRow || lotRow.status !== "active") break;

      const cur = Number.parseFloat(lotRow.currentPrice);
      const inc = minIncrementAmount(lotRow);
      const bidAmount = cur + inc;
      if (bidAmount > max + 1e-9) {
        // Not claimed yet: only a still-waiting row may be settled, never one another replay holds.
        await this.absenteeBidRepo.markLost(row.id, undefined, ["scheduled"]);
        continue;
      }

      const now = new Date();
      const placementKey = absenteePlacementKey(row.id);
      const claimed = await this.absenteeBidRepo.claimExecuting(row.id, now);
      if (!claimed) {
        if (this.bidRepo) {
          const existing = await this.bidRepo.findByInternalPlacementKey(placementKey);
          if (existing) {
            await this.absenteeBidRepo.markExecuted(row.id, existing.id);
          }
        }
        continue;
      }

      const res = await this.bidPlacer.placeBid({
        placedByUserId: row.userId,
        buyerLegalEntityId: row.buyerLegalEntityId,
        lotId,
        amount: bidAmount,
        maxAutoBidAmount: max,
        // The maximum counts from when it was booked, not from this replay.
        ...(row.placedAt ? { maxAutoBidSetAt: new Date(row.placedAt) } : {}),
        placement: { placedVia: "absentee" },
        internalPlacementKey: placementKey,
        // Confirmed when it was booked; only the ceiling is checked now, and caps the maximum.
        absenteeReplay: true,
      });

      if (res.isOk()) {
        await this.absenteeBidRepo.markExecuted(row.id, res.value.id);
      } else if (this.bidRepo) {
        const existing = await this.bidRepo.findByInternalPlacementKey(placementKey);
        if (existing) {
          await this.absenteeBidRepo.markExecuted(row.id, existing.id);
        } else {
          await this.settleRefused(row.id, res.error);
        }
      } else {
        await this.settleRefused(row.id, res.error);
      }
    }
  }
}
