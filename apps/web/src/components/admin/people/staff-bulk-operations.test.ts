import { describe, expect, it } from "vitest";
import { staffBulkOperations } from "./staff-directory-list";

describe("staffBulkOperations", () => {
  it("offers bulk actions to an administrator who may moderate", () => {
    expect(
      staffBulkOperations({ canModerate: true, canModerateStaff: true }).length,
    ).toBeGreaterThan(0);
  });

  it("offers none to a moderator who is not an administrator", () => {
    expect(staffBulkOperations({ canModerate: true, canModerateStaff: false })).toEqual([]);
  });

  it("offers none to someone who cannot moderate", () => {
    expect(staffBulkOperations({ canModerate: false, canModerateStaff: true })).toEqual([]);
  });
});
