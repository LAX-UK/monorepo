import { describe, expect, it } from "vitest";
import { buildStaffShellConfig } from "./build-staff-shell-config";
import { navEntriesToFlatItems, navEntriesToGroups } from "./nav-adapters";

const staffUser = { role: "staff" as const, staffRoles: ["administrator"] as const };

describe("buildStaffShellConfig", () => {
  it("builds grouped nav for platform staff", () => {
    const config = buildStaffShellConfig({ user: staffUser, role: "platform" });
    const groups = navEntriesToGroups(config.nav);
    expect(config.role).toBe("platform");
    expect(groups.length).toBeGreaterThan(0);
    expect(navEntriesToFlatItems(config.nav).length).toBeGreaterThan(groups.length);
    expect(config.mobileNav.map((t) => t.id)).toEqual([
      "home",
      "sales",
      "lots",
      "submissions",
      "more",
    ]);
  });

  it("keeps the shell slots the page passes", () => {
    const config = buildStaffShellConfig({
      user: staffUser,
      role: "platform",
      topSlot: "Top",
      pendingSubmissionCount: 3,
    });
    expect(config.topSlot).toBe("Top");
    expect(config.pendingSubmissionCount).toBe(3);
  });
});
