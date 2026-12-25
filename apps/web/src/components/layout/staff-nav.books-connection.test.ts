import { EMPTY_ADMIN_NAV_COUNTS } from "@/lib/data/http/admin-nav-counts.types";
import { BOOKS_CONNECTION_MANAGE_ACCESS, userHasAccessTo, userStaffRoles } from "@auction/types";
import { describe, expect, it } from "vitest";
import { getStaffNavGroups } from "./staff-nav";

function finance(role: "staff" | "client", staffRole: (typeof userStaffRoles)[number] | null) {
  const groups = getStaffNavGroups(
    role,
    0,
    staffRole ? [staffRole] : [],
    0,
    EMPTY_ADMIN_NAV_COUNTS,
  );
  return groups.find((group) => group.id === "finance");
}

const item = (group: ReturnType<typeof finance>) =>
  group?.items.find((entry) => entry.label === "Zoho Books");

describe("staff nav: Zoho Books", () => {
  it("is offered to Finance and Administrator, in the Finance group after Xero", () => {
    for (const role of ["finance", "administrator"] as const) {
      const group = finance("staff", role);
      expect(item(group)?.href).toBe("/admin/integrations/zoho-books");
      const labels = group?.items.map((entry) => entry.label) ?? [];
      expect(labels.indexOf("Zoho Books")).toBe(labels.indexOf("Xero") + 1);
    }
  });

  it.each(userStaffRoles.filter((role) => role !== "finance" && role !== "administrator"))(
    "is hidden from %s",
    (role) => {
      expect(item(finance("staff", role))).toBeUndefined();
    },
  );

  it("is not offered to a customer", () => {
    expect(item(finance("client", null))).toBeUndefined();
  });

  it("is the same rule as the page's access requirement", () => {
    expect(userHasAccessTo("staff", ["finance"], BOOKS_CONNECTION_MANAGE_ACCESS)).toBe(true);
    expect(userHasAccessTo("staff", ["read_only"], BOOKS_CONNECTION_MANAGE_ACCESS)).toBe(false);
  });
});
