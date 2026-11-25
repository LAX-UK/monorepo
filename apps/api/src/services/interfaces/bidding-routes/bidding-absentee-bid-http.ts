import type { LegalEntityMemberRole, StaffRoles, UserRole } from "@auction/types";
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
  }): Promise<BiddingRouteOutcome<{ id: string }>>;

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
