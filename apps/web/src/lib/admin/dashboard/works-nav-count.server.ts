import "server-only";

import type { AdminNavCounts } from "@/lib/data/http/admin-nav-counts.types";
import { getAdminAssignedWorkCount } from "@/lib/data/http/admin-work-items.server";
import { ADMIN_HOME_ACCESS, type StaffRoles, type UserRole, userHasAccessTo } from "@auction/types";

/**
 * The sidebar's Works count is the open tasks assigned to this person: the same list as Works
 * with its "Mine" filter, left to the areas this role works in. The API counts it over the whole
 * set, with the one function Home's "All N in Works" uses, so the two cannot differ; an item is
 * overdue when its due time has passed. When the count cannot load the badge is left out rather
 * than shown as zero.
 */
export async function withWorksNavCount(
  counts: AdminNavCounts,
  role: UserRole,
  staffRoles: StaffRoles | undefined,
): Promise<AdminNavCounts> {
  if (!userHasAccessTo(role, staffRoles, ADMIN_HOME_ACCESS)) {
    return { ...counts, worksAssignedToYou: 0, worksOverdueForYou: 0 };
  }
  const assigned = await getAdminAssignedWorkCount().catch(() => null);
  if (!assigned) return { ...counts, worksAssignedToYou: 0, worksOverdueForYou: 0 };
  return { ...counts, worksAssignedToYou: assigned.total, worksOverdueForYou: assigned.overdue };
}
