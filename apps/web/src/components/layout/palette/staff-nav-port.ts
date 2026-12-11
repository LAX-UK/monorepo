import type { getStaffNavGroups } from "@/components/layout/staff-nav";

type StaffNavGroups = typeof getStaffNavGroups;

let provider: StaffNavGroups | null = null;

/**
 * Hands the palette the staff menu. The staff frame, which already carries the menu, calls this;
 * the palette every public page loads then needs no copy of the table.
 */
export function provideStaffNavGroups(groups: StaffNavGroups): void {
  provider = groups;
}

/** The staff menu for a person, or nothing until a staff frame has provided it. */
export const staffNavGroups: StaffNavGroups = (...args) => (provider ? provider(...args) : []);
