import { describe, expect, it } from "vitest";
import {
  buildClerkConsoleAlertDefinitions,
  partitionClerkConsoleAlerts,
} from "./clerk-console-alerts";

describe("buildClerkConsoleAlertDefinitions", () => {
  it("prioritizes destructive errors first", () => {
    const alerts = buildClerkConsoleAlertDefinitions({
      paddleRosterEmpty: true,
      pendingTelForLot: 2,
      selfServiceConflict: true,
      error: "Server failed",
      loadWarnings: ["Paddle roster could not be loaded."],
    });

    expect(alerts[0]?.key).toBe("error");
    expect(alerts[1]?.key).toBe("load-warning-0");
    expect(alerts.some((a) => a.key === "paddles")).toBe(true);
  });

  it("says the sale ended, and drops the check-in prompt, once the sale has ended", () => {
    const alerts = buildClerkConsoleAlertDefinitions({
      paddleRosterEmpty: true,
      saleStatus: "ended",
      livePhase: "ended",
      pendingTelForLot: 0,
      selfServiceConflict: false,
    });
    expect(alerts.map((a) => a.key)).toEqual(["sale-ended"]);
  });

  it("shows pre-sale alert only for draft or scheduled sales", () => {
    const draft = buildClerkConsoleAlertDefinitions({
      paddleRosterEmpty: false,
      saleStatus: "draft",
      pendingTelForLot: 0,
      selfServiceConflict: false,
    });
    expect(draft.some((a) => a.key === "sale")).toBe(true);

    const ended = buildClerkConsoleAlertDefinitions({
      paddleRosterEmpty: false,
      saleStatus: "ended",
      pendingTelForLot: 0,
      selfServiceConflict: false,
    });
    expect(ended.some((a) => a.key === "sale")).toBe(false);
  });

  it("shows concluded alert when live phase is concluded", () => {
    const alerts = buildClerkConsoleAlertDefinitions({
      paddleRosterEmpty: false,
      saleStatus: "active",
      livePhase: "concluded",
      pendingTelForLot: 0,
      selfServiceConflict: false,
    });
    expect(alerts.some((a) => a.key === "concluded")).toBe(true);
  });
});

describe("buildClerkConsoleAlertDefinitions offline", () => {
  const base = { paddleRosterEmpty: false, pendingTelForLot: 0, selfServiceConflict: false };

  it("puts the offline notice first, so it is always among the visible alerts", () => {
    const alerts = buildClerkConsoleAlertDefinitions({
      ...base,
      paddleRosterEmpty: true,
      pendingTelForLot: 1,
      error: "Server failed",
      offline: true,
    });
    expect(alerts[0]?.key).toBe("offline");
    expect(partitionClerkConsoleAlerts(alerts, false).visible.map((a) => a.key)).toContain(
      "offline",
    );
  });

  it("says nothing while the screen is connected", () => {
    const alerts = buildClerkConsoleAlertDefinitions({ ...base, offline: false });
    expect(alerts.some((a) => a.key === "offline")).toBe(false);
  });
});

describe("partitionClerkConsoleAlerts", () => {
  it("caps visible alerts unless expanded", () => {
    const alerts = [
      { key: "a", title: "A", body: "a", variant: "default" as const, priority: 1 },
      { key: "b", title: "B", body: "b", variant: "default" as const, priority: 2 },
      { key: "c", title: "C", body: "c", variant: "default" as const, priority: 3 },
    ];

    const capped = partitionClerkConsoleAlerts(alerts, false);
    expect(capped.visible).toHaveLength(2);
    expect(capped.hiddenCount).toBe(1);

    const expanded = partitionClerkConsoleAlerts(alerts, true);
    expect(expanded.visible).toHaveLength(3);
    expect(expanded.hiddenCount).toBe(0);
  });
});
