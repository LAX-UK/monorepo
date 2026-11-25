import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UserDetailContextRail, type UserDetailOrganisation } from "./user-detail-context-rail";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/legal-entity/acting-context.actions", () => ({
  startAdminImpersonationAfterLookup: vi.fn(),
}));

function renderRail(legalEntities: UserDetailOrganisation[]) {
  return render(
    <StaffTooltipProvider>
      <UserDetailContextRail legalEntities={legalEntities} />
    </StaffTooltipProvider>,
  );
}

describe("UserDetailContextRail", () => {
  it("lists the organisations the client belongs to with their role, each with Impersonate", () => {
    renderRail([
      { id: "le-1", displayName: "Harrington Estate", role: "owner" },
      { id: "le-2", displayName: "Harrington Advisors", role: "finance" },
    ]);
    expect(screen.getByRole("link", { name: "Harrington Estate" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Harrington Advisors" })).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Impersonate" })).toHaveLength(2);
    expect(screen.queryByText("No seller organisations")).toBeNull();
  });

  it("says so when the client belongs to none", () => {
    renderRail([]);
    expect(screen.getByText("No seller organisations")).toBeInTheDocument();
  });
});
