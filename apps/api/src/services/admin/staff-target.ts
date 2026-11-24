import type { ILaxAdminRoleReader } from "@auction/persistence/interfaces";
import {
  ADMINISTRATOR_STAFF_ROLE,
  NO_STAFF_ROLES,
  type StaffRole,
  hasStaffRole,
} from "@auction/types";

/**
 * Whether an account counts as staff for the sign-in protection rules. Bid's `role` alone is not
 * enough: someone who holds only LAX Admin roles has no Bid staff profile and reads as a client,
 * so the account also counts as staff when it holds any Bid staff role or any LAX Admin
 * assignment not yet ended, including one that starts later and one whose role name this release
 * does not know. Counting those is deliberate: the rule fails closed, and an account that is about
 * to become staff is protected before it does.
 */
export async function targetIsStaffAccount(
  target: { id: string; role: string; staffRoles?: readonly string[] | undefined },
  laxAdminRoles: Pick<ILaxAdminRoleReader, "holdsAnyCurrent">,
  now: Date = new Date(),
): Promise<boolean> {
  if (target.role === "staff") return true;
  if ((target.staffRoles?.length ?? 0) > 0) return true;
  return laxAdminRoles.holdsAnyCurrent(target.id, now);
}

/**
 * The one rule every sign-in protection entry point applies: only an administrator may act on a
 * staff account. Returns the refusal to send, or null when the actor may go on.
 */
export async function refuseUnlessAdminForStaffTarget(
  actor: { staffRoles?: readonly StaffRole[] | undefined },
  target: { id: string; role: string; staffRoles?: readonly string[] | undefined },
  laxAdminRoles: Pick<ILaxAdminRoleReader, "holdsAnyCurrent">,
  message: string,
): Promise<{ status: 403; message: string } | null> {
  if (!(await targetIsStaffAccount(target, laxAdminRoles))) return null;
  if (hasStaffRole(actor.staffRoles ?? NO_STAFF_ROLES, ADMINISTRATOR_STAFF_ROLE)) return null;
  return { status: 403, message };
}
