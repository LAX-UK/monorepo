import { DEFAULT_DASHBOARD_WIDGETS } from "@/lib/admin/dashboard-widgets.vm";
import type { DashboardDataSources } from "@/lib/admin/dashboard/dashboard-data-sources";
import { createDashboardLoadContext } from "@/lib/admin/dashboard/dashboard-load-context";
import { loadLaxAuctionsSlice } from "@/lib/admin/dashboard/load-lax-auctions.slice";
import type { LaxAuctionsSummary } from "@/lib/data/http/admin-lax-auctions-summary.schema";
import type { StaffRoles } from "@auction/types";
import { describe, expect, it, vi } from "vitest";

const started: LaxAuctionsSummary = {
  recordingStarted: true,
  recordedFrom: "2027-01-11T00:00:00.000Z",
  weekStart: "2027-02-22",
  monthStart: "2027-02-01",
  joined: { week: 4, month: 23 },
  existing: { week: 7, month: 31 },
};

function context(
  staffRoles: StaffRoles,
  getLaxAuctionsSummary: () => Promise<LaxAuctionsSummary>,
  widgets = DEFAULT_DASHBOARD_WIDGETS,
) {
  return createDashboardLoadContext({
    periodDays: 30,
    role: "staff",
    staffRoles,
    widgets,
    sources: { getLaxAuctionsSummary } as unknown as DashboardDataSources,
  });
}

describe("loadLaxAuctionsSlice", () => {
  it.each(["administrator", "client_services"] as const)(
    "reads the summary for %s",
    async (role) => {
      const read = vi.fn().mockResolvedValue(started);
      const slice = await loadLaxAuctionsSlice(context([role], read));
      expect(read).toHaveBeenCalledOnce();
      expect(slice).toEqual({ status: "ready", data: started });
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
  ] as const)("never asks for %s, who cannot open Clients", async (role) => {
    const read = vi.fn().mockResolvedValue(started);
    const slice = await loadLaxAuctionsSlice(context([role], read));
    expect(read).not.toHaveBeenCalled();
    expect(slice).toEqual({ status: "off" });
  });

  it("does not ask when the block is hidden in Customise", async () => {
    const read = vi.fn().mockResolvedValue(started);
    const widgets = DEFAULT_DASHBOARD_WIDGETS.map((w) =>
      w.id === "lax-auctions" ? { ...w, hidden: true } : w,
    );
    const slice = await loadLaxAuctionsSlice(context(["administrator"], read, widgets));
    expect(read).not.toHaveBeenCalled();
    expect(slice).toEqual({ status: "off" });
  });

  it("does not ask when the block is absent from the layout (recording not started)", async () => {
    const read = vi.fn().mockResolvedValue(started);
    const widgets = DEFAULT_DASHBOARD_WIDGETS.filter((w) => w.id !== "lax-auctions");
    const slice = await loadLaxAuctionsSlice(context(["administrator"], read, widgets));
    expect(read).not.toHaveBeenCalled();
    expect(slice).toEqual({ status: "off" });
  });

  it("passes 'recording not started' through as off", async () => {
    const read = vi.fn().mockResolvedValue({ recordingStarted: false });
    expect(await loadLaxAuctionsSlice(context(["administrator"], read))).toEqual({
      status: "off",
    });
  });

  it("reports a failed read as unavailable, without throwing", async () => {
    const read = vi.fn().mockRejectedValue(new Error("down"));
    const slice = await loadLaxAuctionsSlice(context(["client_services"], read));
    expect(slice.status).toBe("unavailable");
  });
});
