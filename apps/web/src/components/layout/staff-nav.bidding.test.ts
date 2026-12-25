import { type UserStaffRole, userStaffRoles } from "@auction/types";
import { describe, expect, it } from "vitest";
import { getStaffNavGroups } from "./staff-nav";

const hrefsFor = (staffRole: UserStaffRole) =>
  getStaffNavGroups("staff", 0, [staffRole]).flatMap((group) =>
    group.items.map((item) => [item.label, item.href] as const),
  );

describe("staff nav: Settings › Bidding", () => {
  it.each(userStaffRoles)("is offered to %s only when they are an administrator", (role) => {
    const entry = hrefsFor(role).find(([, href]) => href === "/admin/settings/bidding");
    if (role === "administrator") expect(entry?.[0]).toBe("Bidding");
    else expect(entry).toBeUndefined();
  });

  it("is not offered to a customer", () => {
    const all = getStaffNavGroups("client", 0, []).flatMap((group) => group.items);
    expect(all.some((item) => item.href === "/admin/settings/bidding")).toBe(false);
  });
});
