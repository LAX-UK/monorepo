import { typedPlaceBidRefusal } from "@auction/domain";
import {
  type LegalEntityMemberRole,
  type StaffRoles,
  type UserRole,
  roleHasCapability,
} from "@auction/types";
import { type BidderIdentityReader, bidderDisplayNames } from "../../lib/bidder-display-names.js";
import { resolveActingBuyerLegalEntity } from "../../lib/resolve-acting-buyer-legal-entity.js";
import type { AbsenteeBidService } from "../absentee-bid.service.js";
import type { ScheduledMaximumResult } from "../interfaces/absentee-bid-service.js";
import type { IBiddingAbsenteeBidHttpApplicationService } from "../interfaces/bidding-routes/bidding-absentee-bid-http.js";
import {
  type BiddingRouteOutcome,
  biddingRouteFromServiceResult,
} from "../interfaces/bidding-routes/bidding-route-http.js";
import type { ScheduledMaximum } from "../interfaces/scheduled-maximum.js";

export class BiddingAbsenteeBidHttpApplicationService
  implements IBiddingAbsenteeBidHttpApplicationService
{
  constructor(
    private readonly absenteeBidService: AbsenteeBidService,
    private readonly bidderIdentities: BidderIdentityReader | null = null,
  ) {}

  async scheduleAbsentee(input: {
    userId: string;
    lotId: string;
    actingLegalEntityId?: string | undefined;
    bodyLegalEntityId?: string | undefined;
    memberRole?: LegalEntityMemberRole | undefined;
    maxAmount: number;
    largeBidConfirmation?: string | undefined;
    idempotencyKey?: string | undefined;
  }): Promise<BiddingRouteOutcome<ScheduledMaximumResult>> {
    const entity = resolveActingBuyerLegalEntity({
      actingLegalEntityId: input.actingLegalEntityId,
      bodyLegalEntityId: input.bodyLegalEntityId,
    });
    if (entity.isErr()) return { kind: "err", error: entity.error };

    const result = await this.absenteeBidService.schedule({
      userId: input.userId,
      lotId: input.lotId,
      buyerLegalEntityId: entity.value,
      memberRole: input.memberRole,
      maxAmount: input.maxAmount,
      ...(input.largeBidConfirmation ? { largeBidConfirmation: input.largeBidConfirmation } : {}),
      idempotencyKey: input.idempotencyKey,
    });
    const outcome = biddingRouteFromServiceResult(result, 201);
    if (outcome.kind !== "err") return outcome;
    const typed = typedPlaceBidRefusal(outcome.error.code, outcome.error.details);
    return typed
      ? { kind: "err", error: { ...outcome.error, code: typed.code, details: typed.details } }
      : outcome;
  }

  async listScheduledForLot(input: {
    lotId: string;
    viewerRole: UserRole;
    viewerStaffRoles?: StaffRoles | undefined;
  }): Promise<BiddingRouteOutcome<ScheduledMaximum[]>> {
    if (!roleHasCapability(input.viewerRole, "auction.manage", input.viewerStaffRoles)) {
      return { kind: "err", error: { message: "Forbidden", status: 403 } };
    }
    const maximums = await this.absenteeBidService.listScheduledForLot(input.lotId);
    const names = await bidderDisplayNames(
      this.bidderIdentities,
      maximums.map((maximum) => maximum.userId),
    );
    return {
      kind: "ok",
      data: maximums.map((maximum) => ({
        ...maximum,
        bidderName: names.get(maximum.userId) ?? null,
      })),
    };
  }
}
