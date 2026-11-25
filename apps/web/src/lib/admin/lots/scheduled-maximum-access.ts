import { staffRoleLabel } from "@/lib/presenters/platform-role/platform-role-registry";
import { staffRolesGranting } from "@auction/types";

/**
 * The roles that may read a lot's waiting maximums, named from the capability matrix (the same
 * `auction.manage` the API checks), never from a list kept here.
 */
export function scheduledMaximumRoleLabels(): string[] {
  return staffRolesGranting(["auction.manage"]).map((role) => staffRoleLabel(role));
}
