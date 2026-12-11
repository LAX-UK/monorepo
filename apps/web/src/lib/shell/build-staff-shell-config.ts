import {
  getStaffMobileBottomTabs,
  getStaffNavGroups,
  getStaffNavItems,
} from "@/components/layout/staff-nav";
import type { SessionUser } from "@/lib/data/contracts";
import type { UserRole } from "@auction/types";
import type { ShellConfig } from "./contracts";
import { appShellNavItemsToNavItems, staffNavGroupsToNavEntries } from "./nav-adapters";
import { type ShellFrameInput, assembleShellConfig } from "./shell-config-frame";

export type BuildStaffShellConfigInput = ShellFrameInput & {
  user: Pick<SessionUser, "role" | "staffRoles">;
  role: "platform" | "finance";
};

/** The staff shell's config: the grouped sidebar, the bottom tabs and the rest under More. */
export function buildStaffShellConfig({
  user,
  role,
  ...frame
}: BuildStaffShellConfigInput): ShellConfig {
  const { pendingSubmissionCount = 0, pendingArtistCount = 0, navCounts } = frame;
  const staffRole = user.role as UserRole;

  const mobileNav = appShellNavItemsToNavItems(
    getStaffMobileBottomTabs(
      staffRole,
      user.staffRoles,
      pendingSubmissionCount,
      pendingArtistCount,
      role === "finance",
      navCounts,
    ),
  );
  const tabIds = new Set(mobileNav.map((item) => item.id));

  return assembleShellConfig(
    {
      role,
      nav: staffNavGroupsToNavEntries(
        getStaffNavGroups(
          staffRole,
          pendingSubmissionCount,
          user.staffRoles,
          pendingArtistCount,
          navCounts,
        ),
      ),
      mobileNav,
      moreSheetNav: appShellNavItemsToNavItems(
        getStaffNavItems(
          staffRole,
          user.staffRoles,
          pendingSubmissionCount,
          pendingArtistCount,
          navCounts,
        ).filter((item) => !tabIds.has(item.id) && item.id !== "more"),
      ),
    },
    frame,
  );
}
