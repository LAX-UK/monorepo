import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = vi.fn();
const load = vi.fn();
vi.mock("@/lib/auth/require-admin-capability", () => ({
  requireAdminCapability: (...args: unknown[]) => require(...args),
}));
vi.mock("@/lib/admin/bid-ceiling/load-bidding-settings-page", () => ({
  loadBiddingSettingsPage: () => load(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/auth/step-up/staff-step-up.client", () => ({
  useAdminStepUp: () => ({ handle: () => false, dialog: null }),
}));
vi.mock("@/lib/admin/bid-ceiling/bid-ceiling.actions", () => ({ changeBidCeilingAction: vi.fn() }));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

import { PLATFORM_ADMIN_ACCESS } from "@/lib/navigation/staff-nav-access";
import AdminBiddingSettingsPage from "./page";

const VIEW = {
  override: "100000000.00",
  effective: "100000000.00",
  inherited: "100000000.00",
  platformDefault: "100000000.00",
  maximum: "1000000000.00",
};

beforeEach(() => {
  require.mockReset().mockResolvedValue({});
  load.mockReset();
});

describe("Settings › Bidding page", () => {
  it("is for administrators only (platform.admin.full)", async () => {
    load.mockResolvedValue({ ok: true, view: VIEW });
    await AdminBiddingSettingsPage();
    expect(require).toHaveBeenCalledWith(PLATFORM_ADMIN_ACCESS, "/admin/settings/bidding");
  });

  it("shows the default bid ceiling", async () => {
    load.mockResolvedValue({ ok: true, view: VIEW });
    render(await AdminBiddingSettingsPage());
    expect(screen.getByRole("heading", { level: 1, name: "Bidding" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Default bid ceiling" })).toBeInTheDocument();
    expect(screen.getByText("£100,000,000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change default" })).toBeInTheDocument();
  });

  it("says so, with no button, when lax bid did not answer", async () => {
    load.mockResolvedValue({ ok: false });
    render(await AdminBiddingSettingsPage());
    expect(screen.getByText("The setting could not load")).toBeInTheDocument();
    expect(screen.getByText("lax bid did not answer. Try again in a moment.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change default" })).not.toBeInTheDocument();
  });
});
