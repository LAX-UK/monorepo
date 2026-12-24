import {
  CustomisePanel,
  DASHBOARD_WIDGET_COPY,
} from "@/components/admin/personal-dashboard/customise-panel";
import {
  allowedDashboardWidgets,
  withoutLaxAuctionsUntilStarted,
} from "@/lib/admin/dashboard-access";
import { DEFAULT_DASHBOARD_WIDGETS } from "@/lib/admin/dashboard-widgets.vm";
import { StaffTooltipProvider } from "@auction/staff-ui";
import type { StaffRoles } from "@auction/types";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/actions/admin-dashboard-widgets", () => ({
  persistAdminDashboardWidgetsAction: vi.fn(),
}));

function openCustomise(staffRoles: StaffRoles, recordingStarted = true) {
  const widgets = withoutLaxAuctionsUntilStarted(
    allowedDashboardWidgets("staff", staffRoles, DEFAULT_DASHBOARD_WIDGETS),
    recordingStarted,
  );
  render(
    <StaffTooltipProvider>
      <CustomisePanel widgets={widgets} staffRoles={staffRoles} />
    </StaffTooltipProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Customise" }));
  return screen.getByRole("group", { name: "Blocks on Overview" });
}

describe("Customise: LAX Auctions entry", () => {
  it("is in the registry with its label and description", () => {
    expect(DASHBOARD_WIDGET_COPY["lax-auctions"]).toEqual({
      label: "LAX Auctions",
      description:
        "Accounts that joined via LAX Auctions, and existing accounts signing in there, this week.",
    });
  });

  it("is listed, on, for Client services", () => {
    const blocks = openCustomise(["client_services"]);
    const box = within(blocks).getByRole("checkbox", { name: /LAX Auctions/ });
    expect(box).toBeChecked();
    expect(
      within(blocks).getByText(DASHBOARD_WIDGET_COPY["lax-auctions"].description),
    ).toBeTruthy();
  });

  it("is listed straight after Numbers", () => {
    const blocks = openCustomise(["administrator"]);
    const names = within(blocks)
      .getAllByRole("checkbox")
      .map((box) => box.getAttribute("id"));
    expect(names.indexOf("overview-block-lax-auctions")).toBe(
      names.indexOf("overview-block-kpi-band") + 1,
    );
  });

  it.each(["administrator", "client_services"] as const)(
    "is not listed for %s before recording starts",
    (role) => {
      const blocks = openCustomise([role], false);
      expect(within(blocks).queryByRole("checkbox", { name: /LAX Auctions/ })).toBeNull();
      expect(within(blocks).getByRole("checkbox", { name: /Numbers/ })).toBeTruthy();
    },
  );

  it.each([
    "sales_manager",
    "saleroom_clerk",
    "cataloguer",
    "specialist",
    "finance",
    "fulfilment",
    "compliance",
    "read_only",
  ] as const)("is not listed for %s", (role) => {
    const blocks = openCustomise([role]);
    expect(within(blocks).queryByRole("checkbox", { name: /LAX Auctions/ })).toBeNull();
  });
});
