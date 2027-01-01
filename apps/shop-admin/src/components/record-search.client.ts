import type { AdminNavIcon } from "@/server/domain/admin-nav.vm";
import type { AdminRecordSearchOutcome } from "@/server/domain/record-search.vm";
import type { StaffCommand, StaffCommandSearch } from "@auction/staff-ui";

/**
 * Turns LAX Admin's record search into ⌘K results. When nothing was found and something could
 * not be searched, it fails, so the palette never says "no results" for records it did not check.
 */
export function recordCommandSearch(
  search: (query: string) => Promise<AdminRecordSearchOutcome>,
  icons: Record<AdminNavIcon, StaffCommand["icon"]>,
): StaffCommandSearch {
  return async (query) => {
    const { records, incomplete } = await search(query);
    if (incomplete && records.length === 0) throw new Error("Record search unavailable");
    return records.map(({ icon, hint, ...record }) => {
      const Icon = icons[icon];
      return { ...record, ...(hint ? { hint } : {}), ...(Icon ? { icon: Icon } : {}) };
    });
  };
}
