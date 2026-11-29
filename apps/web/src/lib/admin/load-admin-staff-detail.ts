import { loadAdminUserDetail } from "@/lib/admin/load-admin-user-detail";
import { type EmailChangeAccess, emailChangeAccessFor } from "@/lib/admin/staff-email-change";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import type { AdminUserDetailPayload } from "@/lib/data/http/admin.server";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import {
  type LaxAdminRolesOverview,
  getServerLaxAdminRoles,
} from "@/lib/data/http/staff-roles.server";
import {
  USERS_DIRECTORY_ACCESS,
  USER_MODERATION_ACCESS,
  USER_ROLE_MANAGEMENT_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import { type UserRole, mayModerateStaffAccounts, userHasAccessTo } from "@auction/types";
import { redirect } from "next/navigation";
import { cache } from "react";

export type AdminStaffDetailBundle = {
  user: AdminUserDetailPayload;
  canManageRoles: boolean;
  canModerate: boolean;
  canModerateStaff: boolean;
  /**
   * Holds a LAX Admin role now. Fails closed: when the roles could not be read the account is
   * treated as a holder, so staff-only actions stay hidden.
   */
  holdsLaxAdminRole: boolean;
  /** The LAX Admin roles for the roles section; null when they could not be read. */
  laxAdminRoles: LaxAdminRolesOverview | null;
  emailChange: EmailChangeAccess;
};

export const loadAdminStaffDetail = cache(
  async (userId: string): Promise<AdminStaffDetailBundle> => {
    await requireAdminCapability(USERS_DIRECTORY_ACCESS, `/admin/staff/${userId}`);
    const user = await loadAdminUserDetail(userId);
    const laxAdminRoles = await getServerLaxAdminRoles(userId).catch(() => null);
    const holdsAssignment = (laxAdminRoles?.assignments.length ?? 0) > 0;
    // Someone with LAX Admin roles only is staff too: their roles are managed on this record.
    if (user.role !== "staff" && !holdsAssignment) {
      redirect(`/admin/clients/${userId}`);
    }
    const sessionUser = await getServerSessionUser();
    const actorRole = (sessionUser?.role ?? "client") as UserRole;
    const actorStaff = sessionUser?.staffRoles;
    const canManageRoles =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, USER_ROLE_MANAGEMENT_ACCESS);
    const canModerate =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, USER_MODERATION_ACCESS);
    const canModerateStaff = mayModerateStaffAccounts(actorStaff);
    return {
      user,
      canManageRoles,
      canModerate,
      canModerateStaff,
      holdsLaxAdminRole: laxAdminRoles === null || holdsAssignment,
      laxAdminRoles,
      emailChange: emailChangeAccessFor(sessionUser),
    };
  },
);
