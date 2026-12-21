import "server-only";

import { getDashboardProfile } from "@/lib/admin/dashboard-profile-registry";
import { domainAllowed } from "@/lib/admin/dashboard/load-work-inbox.slice";
import type { AdminNavCounts } from "@/lib/data/http/admin-nav-counts.types";
import type { AdminWorkItem } from "@/lib/data/http/admin-work-items.schema";
import { getAdminWorkItems } from "@/lib/data/http/admin-work-items.server";
import { ADMIN_HOME_ACCESS, type StaffRoles, type UserRole, userHasAccessTo } from "@auction/types";

const PAGE_SIZE = 50;
const MAX_PAGES = 5;

/**
 * The sidebar's Works count is the open tasks assigned to this person: the same list as Works
 * with its "Mine" filter (the dashboard's assigned filter), left to the areas this role works in.
 * The count is the list's own total for those areas. An item is overdue when its due time has passed. When the list cannot load the count is left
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
  const { queueDomains } = getDashboardProfile(staffRoles);
  const isOverdue = (item: AdminWorkItem) =>
    item.dueAt !== null && Date.parse(item.dueAt) < now.getTime();
  const first = await getAdminWorkItems({ limit: PAGE_SIZE, assignment: "mine" }).catch(() => null);
  if (!first) return { ...counts, worksAssignedToYou: 0, worksOverdueForYou: 0 };

  // The total comes from the list's own counts, so it is exact however long the list is.
  const total = Object.entries(first.counts.byDomain).reduce(
    (sum, [domain, count]) => (domainAllowed(domain, queueDomains) ? sum + count : sum),
    0,
  );

  // The list is ordered with overdue items first, so reading on until one turns up (or the
  // list ends, or the page cap is hit) judges the tone across all items, not only the first page.
  let page = first;
  let overdue = 0;
  for (let read = 1; ; read += 1) {
    overdue = page.items
      .filter((item) => domainAllowed(item.domain, queueDomains))
      .filter(isOverdue).length;
    if (overdue > 0 || !page.nextCursor || read >= MAX_PAGES) break;
    const next = await getAdminWorkItems({
      limit: PAGE_SIZE,
      assignment: "mine",
      cursor: page.nextCursor,
    }).catch(() => null);
    if (!next) break;
    page = next;
  }
  return { ...counts, worksAssignedToYou: total, worksOverdueForYou: overdue };
}
