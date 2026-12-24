import { describe, expect, it } from "vitest";
import {
  DEFAULT_DASHBOARD_WIDGETS,
  mergeDashboardWidgets,
  parseDashboardWidgetsCookie,
} from "./dashboard-widgets.vm";

describe("dashboard-widgets.vm", () => {
  it("merges saved order and visibility with defaults", () => {
    const merged = mergeDashboardWidgets([
      { id: "activity", order: 0, hidden: false },
      { id: "greeting", order: 1, hidden: true },
    ]);
    expect(merged[0]?.id).toBe("activity");
    expect(merged.find((w) => w.id === "greeting")?.hidden).toBe(true);
    expect(merged.length).toBe(DEFAULT_DASHBOARD_WIDGETS.length);
  });

  it("returns defaults for invalid cookie", () => {
    const widgets = parseDashboardWidgetsCookie("not-json");
    expect(widgets.length).toBe(DEFAULT_DASHBOARD_WIDGETS.length);
    expect(widgets.find((w) => w.id === "greeting")?.hidden).toBe(false);
    expect(widgets.find((w) => w.id === "my-queue")?.hidden).toBe(false);
  });

  it("applies administrator role defaults when cookie is absent", () => {
    const widgets = parseDashboardWidgetsCookie(null, ["administrator"]);
    expect(widgets.find((w) => w.id === "saleroom-live")?.hidden).toBe(true);
    expect(widgets.find((w) => w.id === "onsite-radar")?.hidden).toBe(true);
    expect(widgets.find((w) => w.id === "activity")?.hidden).toBe(false);
    expect(widgets.find((w) => w.id === "my-queue")?.hidden).toBe(false);
  });

  it("lists the LAX Auctions block straight after the numbers, shown by default", () => {
    const ids = DEFAULT_DASHBOARD_WIDGETS.map((w) => w.id);
    expect(ids.indexOf("lax-auctions")).toBe(ids.indexOf("kpi-band") + 1);
    const widgets = parseDashboardWidgetsCookie(null, ["client_services"]);
    expect(widgets.find((w) => w.id === "lax-auctions")?.hidden).toBe(false);
  });

  it("keeps a saved layout from before the block existed, with the block added", () => {
    const saved = JSON.stringify([{ id: "kpi-band", order: 0, hidden: true }]);
    const widgets = parseDashboardWidgetsCookie(saved, ["administrator"]);
    expect(widgets.find((w) => w.id === "kpi-band")?.hidden).toBe(true);
    expect(widgets.find((w) => w.id === "lax-auctions")?.hidden).toBe(false);
  });
});
