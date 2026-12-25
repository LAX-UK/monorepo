import type { ClientLaxAuctionsView } from "@/lib/admin/people/client-lax-auctions.vm";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UserDetailContextRail, type UserDetailOrganisation } from "./user-detail-context-rail";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/legal-entity/acting-context.actions", () => ({
  startAdminImpersonationAfterLookup: vi.fn(),
}));

function renderRail(
  legalEntities: UserDetailOrganisation[],
  organisationsDenied = false,
  laxAuctions?: ClientLaxAuctionsView,
) {
  return render(
    <StaffTooltipProvider>
      <UserDetailContextRail
        legalEntities={legalEntities}
        organisationsDenied={organisationsDenied}
        {...(laxAuctions ? { laxAuctions } : {})}
      />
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
    expect(screen.queryByText("No organisations")).toBeNull();
  });

  it("says so when the client belongs to none", () => {
    renderRail([]);
    expect(screen.getByText("No organisations")).toBeInTheDocument();
  });

  it("says the organisations are not shown, instead of none, when the viewer cannot browse them", () => {
    renderRail([], true);
    expect(screen.getByText("Organisations are not shown")).toBeInTheDocument();
    expect(screen.queryByText("No organisations")).toBeNull();
  });

  it("adds the LAX Auctions section after Organisations once recording has started", () => {
    renderRail([], false, {
      visible: true,
      recordedFrom: "2026-01-11T00:00:00.000Z",
      joinedVia: false,
      state: "signed_in",
      firstSignedInAt: "2026-01-14T04:53:00.000Z",
      lastSignedInAt: "2026-02-24T19:12:00.000Z",
    });
    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titles).toEqual(["Organisations", "LAX Auctions"]);
  });

  it("shows no LAX Auctions section by default, or when hidden", () => {
    renderRail([]);
    expect(screen.queryByRole("heading", { name: "LAX Auctions" })).toBeNull();
  });

  it("keeps the LAX Auctions section when the viewer cannot browse organisations", () => {
    renderRail([], true, {
      visible: true,
      recordedFrom: "2026-01-11T00:00:00.000Z",
      joinedVia: false,
      state: "none",
      firstSignedInAt: null,
      lastSignedInAt: null,
    });
    expect(screen.getByText("Organisations are not shown")).toBeInTheDocument();
    expect(screen.getByText("No LAX Auctions sign-in")).toBeInTheDocument();
  });
});
