import { enquirySignatureTeamOf as enquirySignatureTeam } from "@auction/domain";
import {
  ENQUIRY_ASSIGN_ACCESS,
  ENQUIRY_REPLY_ACCESS,
  MARKETING_ENQUIRIES_ACCESS,
  PRIVATE_SALE_ENQUIRIES_READ_ACCESS,
  type StaffRoles,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import type { Context } from "hono";
import type { EnquiryStaffViewer } from "../services/interfaces/marketing-enquiry-service.js";

/** What the signed-in person may read and do on enquiries, from their capabilities. */
export function enquiryViewerOf(c: Context): EnquiryStaffViewer {
  return enquiryViewerFor(
    c.get("userId") as string,
    c.get("userRole") as UserRole,
    c.get("userStaffRoles") as StaffRoles | undefined,
  );
}

/** The same, for a person known by id and roles rather than by a request. */
export function enquiryViewerFor(
  userId: string,
  role: UserRole,
  staff: StaffRoles | undefined,
): EnquiryStaffViewer {
  return {
    userId,
    readsGeneral: userHasAccessTo(role, staff, MARKETING_ENQUIRIES_ACCESS),
    readsPrivateSale: userHasAccessTo(role, staff, PRIVATE_SALE_ENQUIRIES_READ_ACCESS),
    canAssign: userHasAccessTo(role, staff, ENQUIRY_ASSIGN_ACCESS),
    canReply: userHasAccessTo(role, staff, ENQUIRY_REPLY_ACCESS),
    signatureTeam: enquirySignatureTeam(staff),
  };
}
