import { EMPTY_ADMIN_NAV_COUNTS } from "@/lib/data/http/admin-nav-counts.types";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getAdminAssignedWorkCount = vi.fn();
vi.mock("@/lib/data/http/admin-work-items.server", () => ({
  getAdminAssignedWorkCount: () => getAdminAssignedWorkCount(),
}));

import { withWorksNavCount } from "./works-nav-count.server";

beforeEach(() => {
  getAdminAssignedWorkCount.mockReset();
});

describe("withWorksNavCount", () => {
  it("takes the total and the overdue count from the API's one counting function", async () => {
    getAdminAssignedWorkCount.mockResolvedValue({ total: 120, overdue: 4 });
    const counts = await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "staff", ["administrator"]);
    expect(counts.worksAssignedToYou).toBe(120);
    expect(counts.worksOverdueForYou).toBe(4);
    expect(getAdminAssignedWorkCount).toHaveBeenCalledTimes(1);
  });

  it("leaves the badge out when the count cannot load", async () => {
    getAdminAssignedWorkCount.mockRejectedValue(new Error("down"));
    const counts = await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "staff", ["administrator"]);
    expect(counts.worksAssignedToYou).toBe(0);
    expect(counts.worksOverdueForYou).toBe(0);
  });

  it("does not ask for someone who cannot open Home", async () => {
    const counts = await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "client", undefined);
    expect(getAdminAssignedWorkCount).not.toHaveBeenCalled();
    expect(counts.worksAssignedToYou).toBe(0);
  });
});
