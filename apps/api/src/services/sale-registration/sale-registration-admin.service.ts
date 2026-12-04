import { type Result, err, ok } from "neverthrow";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type {
  ISaleRegistrationAdminService,
  SaleRegistrationAdminRow,
  SaleRegistrationServiceError,
} from "../interfaces/sale-registration-service.js";
import { paddleFailure } from "../paddle-allocation-failure.js";
import { publishPaddleAssigned } from "../paddle-events.js";
import { recordPaddleAllocation } from "../paddle-metrics.js";
import type { SaleRegistrationContext } from "./sale-registration-context.js";
import { toBidLimitString } from "./sale-registration-request.mapper.js";

export class SaleRegistrationAdminService implements ISaleRegistrationAdminService {
  constructor(
    private readonly ctx: SaleRegistrationContext,
    private readonly events: IDomainEventSink,
  ) {}

  /** Records a staff decision so the person is told by email; the decision itself is already saved. */
  private async publish(
    sink: IDomainEventSink,
    eventType: "sale_registration.decided" | "sale_registration.bid_limit_changed",
    row: { id: string; saleId: string; userId: string; buyerLegalEntityId: string },
    decidedByUserId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await sink.publish({
      aggregateType: "sale_registration",
      aggregateId: row.id,
      eventType,
      payload: {
        saleId: row.saleId,
        userId: row.userId,
        buyerLegalEntityId: row.buyerLegalEntityId,
        ...payload,
      },
      actorUserId: decidedByUserId,
      actingLegalEntityId: null,
      schemaVersion: 1,
      producer: "apps/api",
    });
  }

  async listForSaleAdmin(input: {
    saleId: string;
    status?: "pending" | "approved" | "rejected" | "withdrawn" | undefined;
  }): Promise<SaleRegistrationAdminRow[]> {
    return this.ctx.registrationRepo.listForAdmin(input);
  }

  async approve(input: {
    saleId: string;
    registrationId: string;
    decidedByUserId: string;
  }): Promise<Result<void, SaleRegistrationServiceError>> {
    const row = await this.ctx.registrationRepo.findByIdAndSale(input.registrationId, input.saleId);
    if (!row) {
      return err({ message: "Registration not found", status: 404 });
    }
    if (row.status !== "pending") {
      return err({ message: "Only pending registrations can be approved", status: 400 });
    }
    const started = Date.now();
    try {
      const approved = await this.ctx.registrationRepo.approveWithPaddle(
        input.registrationId,
        input.decidedByUserId,
        // Recorded in the approval's own transaction: the approval, the paddle and both events
        // are saved together or not at all.
        async (tx, { registration, paddle }) => {
          const sink = this.events.withTx(tx);
          await this.publish(
            sink,
            "sale_registration.decided",
            registration,
            input.decidedByUserId,
            {
              decision: "approved",
              bidLimit: registration.bidLimit,
              paddleNumber: paddle.paddleNumber,
            },
          );
          await publishPaddleAssigned(sink, {
            saleId: registration.saleId,
            registrationId: registration.id,
            userId: registration.userId,
            buyerLegalEntityId: registration.buyerLegalEntityId,
            paddleNumber: paddle.paddleNumber,
            previousPaddleNumber: null,
            trigger: "approval",
            actorUserId: input.decidedByUserId,
          });
        },
      );
      if (!approved) {
        return err({
          message: "Someone else has already decided this registration",
          status: 409,
          code: "registration_already_decided",
        });
      }
      recordPaddleAllocation("approval", approved.paddle.outcome, Date.now() - started);
      return ok(undefined);
    } catch (e) {
      const failure = paddleFailure(e);
      if (!failure) throw e;
      recordPaddleAllocation("approval", "failed", Date.now() - started);
      return err(failure);
    }
  }

  async reject(input: {
    saleId: string;
    registrationId: string;
    decidedByUserId: string;
    reason?: string | undefined;
  }): Promise<Result<void, SaleRegistrationServiceError>> {
    const row = await this.ctx.registrationRepo.findByIdAndSale(input.registrationId, input.saleId);
    if (!row) {
      return err({ message: "Registration not found", status: 404 });
    }
    if (row.status !== "pending") {
      return err({ message: "Only pending registrations can be rejected", status: 400 });
    }
    await this.ctx.registrationRepo.setRejected(
      input.registrationId,
      input.decidedByUserId,
      input.reason ?? null,
    );
    await this.publish(this.events, "sale_registration.decided", row, input.decidedByUserId, {
      decision: "declined",
      reason: input.reason ?? null,
    });
    return ok(undefined);
  }

  async updateBidLimit(input: {
    saleId: string;
    registrationId: string;
    bidLimit: number | null;
    decidedByUserId: string;
  }): Promise<Result<void, SaleRegistrationServiceError>> {
    const row = await this.ctx.registrationRepo.findByIdAndSale(input.registrationId, input.saleId);
    if (!row) {
      return err({ message: "Registration not found", status: 404 });
    }
    if (row.status !== "approved") {
      return err({
        message: "Only approved registrations can update bid limits",
        status: 400,
      });
    }
    const bidLimitStr = input.bidLimit != null ? toBidLimitString(input.bidLimit) : null;
    await this.ctx.registrationRepo.updateBidLimit(
      input.registrationId,
      bidLimitStr,
      input.decidedByUserId,
    );
    if (row.bidLimit !== bidLimitStr) {
      await this.publish(
        this.events,
        "sale_registration.bid_limit_changed",
        row,
        input.decidedByUserId,
        { previousLimit: row.bidLimit, limit: bidLimitStr },
      );
    }
    return ok(undefined);
  }
}
