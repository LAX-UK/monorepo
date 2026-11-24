import type { ILaxAdminRoleReader } from "@auction/persistence/interfaces";

/**
 * Whether an account counts as staff for the sign-in protection rules. Bid's `role` alone is not
 * enough: someone who holds only LAX Admin roles has no Bid staff profile and reads as a client,
 * so the account also counts as staff when it holds any Bid staff role or any current LAX Admin
 * role (including one that starts later).
 */
export async function targetIsStaffAccount(
  target: { id?: string; role: string; staffRoles?: readonly string[] | undefined },
  targetUserId: string,
  laxAdminRoles: Pick<ILaxAdminRoleReader, "listCurrent">,
  now: Date = new Date(),
): Promise<boolean> {
  if (target.role === "staff") return true;
  if ((target.staffRoles?.length ?? 0) > 0) return true;
  const current = await laxAdminRoles.listCurrent(targetUserId, now);
  return current.length > 0;
}
