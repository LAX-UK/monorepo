import { EMPTY_ADMIN_NAV_COUNTS } from "@/lib/data/http/admin-nav-counts.types";
import { STAFF_OVERVIEW_ACCESS, userHasAccessTo, userStaffRoles } from "@auction/types";
import { describe, expect, it } from "vitest";
import { findStaffNavItemForPath, getStaffNavGroups } from "./staff-nav";

function top(staffRole: (typeof userStaffRoles)[number] = "administrator", counts = {}) {
  const groups = getStaffNavGroups("staff", 0, [staffRole], 0, {
    ...EMPTY_ADMIN_NAV_COUNTS,
    ...counts,
  });
  return groups.find((group) => group.id === "overview")?.items ?? [];
}

describe("staff nav: Home, Works, Inbox", () => {
  it("lists Home, then Works, then Inbox", () => {
    expect(top().map((item) => [item.label, item.href])).toEqual([
      ["Home", "/admin"],
      ["Works", "/admin/works"],
      ["Inbox", "/admin/inbox"],
    ]);
  });

  it("no longer calls the first item Dashboard", () => {
    const labels = getStaffNavGroups("staff", 0, ["administrator"]).flatMap((g) =>
      g.items.map((i) => i.label),
    );
    expect(labels).not.toContain("Dashboard");
  });

  it("shows Works to exactly the people who see Home", () => {
    for (const role of userStaffRoles) {
      const labels = top(role).map((item) => item.label);
      expect(labels.includes("Works")).toBe(labels.includes("Home"));
      if (labels.includes("Works")) {
        expect(userHasAccessTo("staff", [role], STAFF_OVERVIEW_ACCESS)).toBe(true);
      }
    }
  });

  it("is not offered to a customer", () => {
    const groups = getStaffNavGroups("client", 0, []);
    expect(groups.flatMap((g) => g.items).some((item) => item.href === "/admin/works")).toBe(false);
  });

  it("has no badge when nothing is assigned to this person", () => {
    const works = top().find((item) => item.id === "works");
    expect(works?.badge).toBeUndefined();
    expect(works?.badgeTone).toBeUndefined();
  });

  it("counts the open tasks assigned to this person in the neutral tone", () => {
    const works = top("administrator", { worksAssignedToYou: 4 }).find((i) => i.id === "works");
    expect(works?.badge).toBe(4);
    expect(works?.badgeTone).toBe("default");
  });

  it("turns red only when one of them is overdue", () => {
    const works = top("administrator", { worksAssignedToYou: 4, worksOverdueForYou: 1 }).find(
      (i) => i.id === "works",
    );
    expect(works?.badge).toBe(4);
    expect(works?.badgeTone).toBe("danger");
  });

  it("is current on Works and its queries, and Home only on /admin", () => {
    const [home, works] = top();
    expect(home?.match?.("/admin")).toBe(true);
    expect(home?.match?.("/admin/works")).toBe(false);
    expect(works?.match?.("/admin/works")).toBe(true);
    expect(works?.match?.("/admin")).toBe(false);
  });

  it("resolves the path to its own nav item", () => {
    expect(findStaffNavItemForPath("/admin/works")?.label).toBe("Works");
    expect(findStaffNavItemForPath("/admin")?.label).toBe("Home");
  });
});
