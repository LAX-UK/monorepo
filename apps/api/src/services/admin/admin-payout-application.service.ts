import type { CreatePayoutAdjustmentInput, ResolveBlockedPayoutInput } from "@auction/validators";
import type { IAdminPayoutApplicationService } from "../interfaces/admin-routes/admin-finance-routes.js";
import type { IPayoutStatementApplicationService } from "../interfaces/finance-routes/finance-payout-statement.js";
import type {
  CreateSettlementResult,
  IPayoutAdminService,
  IPayoutSettlementService,
  PayoutReversalActor,
} from "../interfaces/payout.js";
import type { AdminListPayoutsFilter, ConfirmedSettlement } from "../interfaces/payout.js";
import type { AdminBlockedPayoutResolutionService } from "./admin-blocked-payout-resolution.service.js";
import type { AdminFailedPayoutRetryService } from "./admin-failed-payout-retry.service.js";
import type { AdminPayoutListPage } from "./admin-payout-list-query.service.js";
import type { AdminPayoutSendNowService, SendNowRequest } from "./admin-payout-send-now.service.js";

export class AdminPayoutApplicationService implements IAdminPayoutApplicationService {
  constructor(
    private readonly payouts: IPayoutAdminService,
    private readonly settlements: IPayoutSettlementService,
    private readonly payoutStatement: IPayoutStatementApplicationService,
    private readonly failedRetries: Pick<AdminFailedPayoutRetryService, "retry">,
    private readonly blockedResolutions: Pick<AdminBlockedPayoutResolutionService, "resolve">,
    private readonly sendNows: Pick<AdminPayoutSendNowService, "preview" | "send">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  adminListPage(
    filter: AdminListPayoutsFilter & { limit: number; offset: number },
  ): Promise<AdminPayoutListPage> {
    return this.payouts.adminListPage(filter);
  }

  adminSettlementPreview(legalEntityId: string) {
    return this.payouts.adminSettlementPreview(legalEntityId);
  }

  /**
   * Settles one entity for the period after its last settled one. The period is worked out inside
   * the settlement, under the entity's lock, never taken as open-ended, and an overlap is refused.
   */
  async createSettlement(
    actorUserId: string,
    input: {
      legalEntityId: string;
      reason: string;
      periodStart?: Date;
      confirmed?: ConfirmedSettlement;
    },
  ): Promise<CreateSettlementResult> {
    return this.settlements.createSettlement(actorUserId, {
      legalEntityId: input.legalEntityId,
      periodEnd: this.now(),
      ...(input.periodStart ? { periodStart: input.periodStart } : {}),
      reason: input.reason,
      ...(input.confirmed ? { confirmed: input.confirmed } : {}),
    });
  }

  moveLineToNextPayout(
    actorUserId: string,
    input: { payoutId: string; lineId: string; reason: string },
  ) {
    return this.settlements.moveLineToNextPayout(actorUserId, input);
  }

  moveHeldLineBack(actorUserId: string, input: { lineId: string; reason: string }) {
    return this.settlements.moveHeldLineBack(actorUserId, input);
  }

  addAdjustment(actorUserId: string, payoutId: string, body: CreatePayoutAdjustmentInput) {
    return this.payouts.addAdjustment(actorUserId, payoutId, body);
  }

  markPaid(
    actorUserId: string,
    payoutId: string,
    body: { stripeTransferId: string; reason: string },
  ) {
    return this.payouts.markPaid(actorUserId, payoutId, body);
  }

  retryFailedTransfer(actorUserId: string, payoutId: string, reason: string) {
    return this.failedRetries.retry(actorUserId, payoutId, reason);
  }

  sendNowPreview(payoutId: string) {
    return this.sendNows.preview(payoutId);
  }

  sendNow(actorUserId: string, payoutId: string, request: SendNowRequest) {
    return this.sendNows.send(actorUserId, payoutId, request);
  }

  resolveBlockedPayout(actorUserId: string, payoutId: string, body: ResolveBlockedPayoutInput) {
    return this.blockedResolutions.resolve(actorUserId, payoutId, body);
  }

  adminManualReverse(actor: PayoutReversalActor, payoutId: string, input: { reason: string }) {
    return this.payouts.adminManualReverse(actor, payoutId, input);
  }

  resolveStatementPdf(payoutId: string) {
    return this.payoutStatement.resolveForAdmin(payoutId);
  }
}
