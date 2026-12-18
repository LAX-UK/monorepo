import {
  ENQUIRY_ASSIGN_ACCESS,
  ENQUIRY_REPLY_ACCESS,
  MARKETING_ENQUIRIES_ACCESS,
  PRIVATE_SALE_ENQUIRIES_READ_ACCESS,
  type StaffRoles,
  type UserRole,
  laxStaffRoleOption,
  primaryStaffRole,
  userHasAccessTo,
} from "@auction/types";
import type { Context } from "hono";
import type { EnquiryStaffViewer } from "../services/interfaces/marketing-enquiry-service.js";

/** What the signed-in person may read and do on enquiries, from their capabilities. */
export function enquiryViewerOf(c: Context): EnquiryStaffViewer {
  const role = c.get("userRole") as UserRole;
  const staff = c.get("userStaffRoles") as StaffRoles | undefined;
  return {
    userId: c.get("userId") as string,
    readsGeneral: userHasAccessTo(role, staff, MARKETING_ENQUIRIES_ACCESS),
    readsPrivateSale: userHasAccessTo(role, staff, PRIVATE_SALE_ENQUIRIES_READ_ACCESS),
    canAssign: userHasAccessTo(role, staff, ENQUIRY_ASSIGN_ACCESS),
    canReply: userHasAccessTo(role, staff, ENQUIRY_REPLY_ACCESS),
  };
}

/** The team named in the signature of a reply when the person holds no role the list knows. */
const DEFAULT_SIGNATURE_TEAM = "Client services";

/**
 * The team a staff reply is signed with, from the sender's own roles: the label of their first
 * Bid role ("Client services", "Specialist"). The client sees this beside the sender's first name,
 * so it comes from the session, never from the request.
 */
export function enquirySignatureTeamOf(c: Context): string {
  const roles = (c.get("userStaffRoles") as StaffRoles | undefined) ?? [];
  const role = primaryStaffRole(roles);
  return (role ? laxStaffRoleOption("bid", role)?.label : null) ?? DEFAULT_SIGNATURE_TEAM;
}
