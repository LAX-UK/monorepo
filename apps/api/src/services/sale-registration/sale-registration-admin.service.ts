import { type Result, err, ok } from "neverthrow";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type {
  ISaleRegistrationAdminService,
  SaleRegistrationAdminRow,
  SaleRegistrationRow,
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

  /** The decision lost: someone else (or the bidder) moved the registration first. */
  private async lostDecision(
    registrationId: string,
    saleId: string,
  ): Promise<SaleRegistrationServiceError> {
    const current = await this.ctx.registrationRepo.findByIdAndSale(registrationId, saleId);
    if (!current) return { message: "Registration not found", status: 404 };
    return decisionConflict(current.status);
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
    if (row.status !== "pending") return err(decisionConflict(row.status));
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
          // A bidder who asked again keeps the number they held: nothing was assigned to record.
          if (paddle.outcome === "kept") return;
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
      if (!approved) return err(await this.lostDecision(input.registrationId, input.saleId));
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
    if (row.status !== "pending") return err(decisionConflict(row.status));
    const decided = await this.ctx.registrationRepo.setRejected(
      input.registrationId,
      input.decidedByUserId,
      input.reason ?? null,
    );
    if (!decided) return err(await this.lostDecision(input.registrationId, input.saleId));
    await this.publish(this.events, "sale_registration.decided", decided, input.decidedByUserId, {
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
    if (row.status !== "approved") return err(notApprovedConflict(row.status));
    const bidLimitStr = input.bidLimit != null ? toBidLimitString(input.bidLimit) : null;
    const changed = await this.ctx.registrationRepo.updateBidLimit(
      input.registrationId,
      bidLimitStr,
      input.decidedByUserId,
    );
    if (!changed) {
      const current = await this.ctx.registrationRepo.findByIdAndSale(
        input.registrationId,
        input.saleId,
      );
      if (!current) return err({ message: "Registration not found", status: 404 });
      return err(notApprovedConflict(current.status));
    }
    if (changed.previousBidLimit !== bidLimitStr) {
      await this.publish(
        this.events,
        "sale_registration.bid_limit_changed",
        changed.row,
        input.decidedByUserId,
        { previousLimit: changed.previousBidLimit, limit: bidLimitStr },
      );
    }
    return ok(undefined);
  }
}

export const REGISTRATION_ALREADY_DECIDED_MESSAGE =
  "Someone else has already decided this registration";
export const REGISTRATION_WITHDRAWN_MESSAGE =
  "This registration was withdrawn and can no longer be decided";

/** A decision can only start from pending; any other state is a 409 that names the state it is in. */
function decisionConflict(
  currentStatus: SaleRegistrationRow["status"],
): SaleRegistrationServiceError {
  return {
    message:
      currentStatus === "withdrawn"
        ? REGISTRATION_WITHDRAWN_MESSAGE
        : REGISTRATION_ALREADY_DECIDED_MESSAGE,
    status: 409,
    code: "registration_already_decided",
    currentStatus,
  };
}

function notApprovedConflict(
  currentStatus: SaleRegistrationRow["status"],
): SaleRegistrationServiceError {
  return {
    message: "Only approved registrations can update bid limits",
    status: 409,
    code: "registration_not_approved",
    currentStatus,
  };
}
