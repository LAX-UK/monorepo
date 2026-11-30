import { buildListHref } from "@/lib/admin/admin-list-params";
import { defineListSort } from "@/lib/admin/define-list-sort";
import { STAFF_LIST_PATH } from "@/lib/admin/people/build-staff-list-page-model";
import { accountStanding } from "@/lib/admin/people/clients-staff-list.vm";
import { peopleRecordHref } from "@/lib/admin/people/people-record-href";
import { staffPlatformBadges } from "@/lib/admin/people/staff-access-presenter";
import { staffRoleFilterOptions, staffRolesLabel } from "@/lib/admin/staff-role-presenter";
import type { AdminUserRow } from "@/lib/data/http/admin-users.types";
import type { StatusPresentation } from "@auction/staff-ui";
import {
  type LaxStaffAccessProduct,
  type UserStaffRole,
  normalizeStaffRoles,
} from "@auction/types";

export type StaffListSearch = Record<string, string | string[] | undefined>;

/** One staff member as the staff list shows them; plain data for the client component. */
export type StaffDirectoryRow = {
  id: string;
  name: string;
  email: string;
  account: StatusPresentation;
  staffRole: UserStaffRole | null;
  /** Every role they hold now: "Cataloguer and Fulfilment". */
  staffRoleLabel: string;
  staffRoles: UserStaffRole[];
  /** "Bid · Finance", one per LAX tool they can use. */
  access: string[];
  /** On, Off, or null when the access service did not say. */
  twoFactor: boolean | null;
  lastSignInAt: string | null;
  joinedAt: string;
  suspended: boolean;
  /** The staff member's page, remembering this list (`?list=`). */
  href: string;
};

type AccessSummary = {
  platforms: readonly { product: LaxStaffAccessProduct; role: string }[];
  twoFactorEnabled: boolean | null;
  lastSignInAt: string | null;
};

export function toStaffDirectoryRows(
  rows: readonly AdminUserRow[],
  access: Record<string, AccessSummary>,
  listQuery: string,
): StaffDirectoryRow[] {
  return rows.map((row) => {
    const summary = access[row.id];
    const staffRole = (row.staffRole as UserStaffRole | null) ?? null;
    const staffRoles = normalizeStaffRoles(row.staffRoles ?? []);
    return {
      id: row.id,
      name: row.name?.trim() || row.email,
      email: row.email,
      account: accountStanding(row),
      staffRole,
      staffRoles,
      staffRoleLabel: staffRolesLabel(staffRoles),
      access: summary ? staffPlatformBadges(summary.platforms).map((badge) => badge.label) : [],
      twoFactor: summary?.twoFactorEnabled ?? row.twoFactorEnabled,
      lastSignInAt: summary?.lastSignInAt ?? null,
      joinedAt: row.createdAt,
      suspended: row.suspendedAt !== null,
      href: peopleRecordHref(STAFF_LIST_PATH, row.id, listQuery),
    };
  });
}

export function staffListHref(
  current: StaffListSearch,
  patch: Record<string, string | number | null | undefined>,
): string {
  return buildListHref(STAFF_LIST_PATH, current, {
    offset: 0,
    staff: null,
    suspended: null,
    ...patch,
  });
}

export const STAFF_ROLE_FILTERS = staffRoleFilterOptions;

/** The role filter's choices, each with how many people hold that role among the matches. */
export function staffRoleFilterChoices(byStaffRole: Readonly<Record<string, number>>) {
  return STAFF_ROLE_FILTERS.map((option) => ({
    ...option,
    ...(byStaffRole[option.value] !== undefined ? { count: byStaffRole[option.value] } : {}),
  }));
}

/** Newest first, unless the person sorts by name or oldest first. */
export const staffSort = defineListSort(
  {
    name: { asc: "name_asc", desc: "name_desc" },
    joined: { asc: "created_asc", desc: "created_desc" },
  },
  "created_desc",
);
