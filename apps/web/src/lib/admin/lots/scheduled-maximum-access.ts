import { staffRoleLabel } from "@/lib/presenters/platform-role/platform-role-registry";
import { SALES_ACCESS, requirementCapabilities, staffRolesGranting } from "@auction/types";

/**
 * The roles that may read a lot's waiting maximums, named from the capability matrix (the sales
 * access (`auction.manage`) the API checks), never from a list kept here.
 */
export function scheduledMaximumRoleLabels(): string[] {
  return staffRolesGranting(requirementCapabilities(SALES_ACCESS)).map((role) =>
    staffRoleLabel(role),
  );
}
