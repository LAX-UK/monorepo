import {
  staffRoleFilterOptions,
  staffRoleLabel,
} from "@/lib/presenters/platform-role/platform-role-registry";
import { formatStaffRoles } from "@auction/staff-ui";
import { type StaffRoles, normalizeStaffRoles } from "@auction/types";

export { staffRoleFilterOptions, staffRoleLabel };

/**
 * Every role a person holds, for headers and badges: "Cataloguer and Fulfilment". Someone who
 * holds none reads as `fallback`: their platform role where the caller has it, else "No staff role".
 */
export function staffRolesLabel(roles: StaffRoles | undefined, fallback = "No staff role"): string {
  return formatStaffRoles(
    normalizeStaffRoles(roles ?? []).map((role) => staffRoleLabel(role)),
    fallback,
  );
}
