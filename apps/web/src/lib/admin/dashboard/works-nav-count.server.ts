import "server-only";

import { getDashboardProfile } from "@/lib/admin/dashboard-profile-registry";
import { domainAllowed } from "@/lib/admin/dashboard/load-work-inbox.slice";
import type { AdminNavCounts } from "@/lib/data/http/admin-nav-counts.types";
import { getAdminWorkItems } from "@/lib/data/http/admin-work-items.server";
import { ADMIN_HOME_ACCESS, type StaffRoles, type UserRole, userHasAccessTo } from "@auction/types";

/**
 * The sidebar's Works count is the open tasks assigned to this person: the same list as Works
 * with its "Mine" filter (the dashboard's assigned filter), left to the areas this role works in.
 * An item is overdue when its due time has passed. When the list cannot load the count is left
 * out rather than shown as zero.
 */
export async function withWorksNavCount(
  counts: AdminNavCounts,
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  now: Date = new Date(),
): Promise<AdminNavCounts> {
  if (!userHasAccessTo(role, staffRoles, ADMIN_HOME_ACCESS)) {
    return { ...counts, worksAssignedToYou: 0, worksOverdueForYou: 0 };
  }
  const mine = await getAdminWorkItems({ limit: 50, assignment: "mine" }).catch(() => null);
  if (!mine) return { ...counts, worksAssignedToYou: 0, worksOverdueForYou: 0 };
  const { queueDomains } = getDashboardProfile(staffRoles);
  const items = mine.items.filter((item) => domainAllowed(item.domain, queueDomains));
  const overdue = items.filter(
    (item) => item.dueAt !== null && Date.parse(item.dueAt) < now.getTime(),
  );
  return { ...counts, worksAssignedToYou: items.length, worksOverdueForYou: overdue.length };
}
