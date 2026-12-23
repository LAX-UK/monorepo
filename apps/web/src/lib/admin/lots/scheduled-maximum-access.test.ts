import { describe, expect, it } from "vitest";
import { scheduledMaximumRoleLabels } from "./scheduled-maximum-access";

describe("scheduledMaximumRoleLabels", () => {
  it("names the roles that hold auction management, from the capability matrix", () => {
    const labels = scheduledMaximumRoleLabels();
    expect(labels).toContain("Administrator");
    expect(labels).toContain("Sales manager");
    expect(labels).not.toContain("Read-only");
  });
});
