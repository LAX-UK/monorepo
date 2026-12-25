import type { LegalEntityMemberRole, StaffRoles, UserRole } from "@auction/types";
import type { ScheduledMaximumResult } from "../absentee-bid-service.js";
import type { ScheduledMaximum } from "../scheduled-maximum.js";
import type { BiddingRouteOutcome } from "./bidding-route-http.js";

export interface IBiddingAbsenteeBidHttpApplicationService {
  scheduleAbsentee(input: {
    userId: string;
    lotId: string;
    actingLegalEntityId?: string | undefined;
    bodyLegalEntityId?: string | undefined;
    memberRole?: LegalEntityMemberRole | undefined;
    maxAmount: number;
    largeBidConfirmation?: string | undefined;
    idempotencyKey?: string | undefined;
  }): Promise<BiddingRouteOutcome<ScheduledMaximumResult>>;

  /**
   * The maximums waiting on a lot, with who left each one. Staff only: a maximum is never shown
   * to another bidder.
   */
  listScheduledForLot(input: {
    lotId: string;
    viewerRole: UserRole;
    viewerStaffRoles?: StaffRoles | undefined;
  }): Promise<BiddingRouteOutcome<ScheduledMaximum[]>>;
}
