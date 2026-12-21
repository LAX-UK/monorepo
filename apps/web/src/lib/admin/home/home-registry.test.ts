import { userStaffRoles } from "@auction/types";
import {
  HOME_CHART_IDS,
  HOME_KPI_DEFINITIONS,
  HOME_ROLE_SETS,
  planHomeMetrics,
} from "@auction/validators";
import { describe, expect, it } from "vitest";
import { buildHomeModel } from "./home-model";
import {
  HOME_BLOCK_DEFINITIONS,
  HOME_BLOCK_IDS,
  HOME_BLOCK_ORDER,
  HOME_CHART_LABELS,
  HOME_CLERK_BLOCK_ORDER,
  HOME_HEADER_ACTIONS,
  HOME_KPI_LABELS,
  homeChartEntry,
  homeKpiEntry,
} from "./home-registry";
import { STATE, fakeLoaders, session } from "./home-test-support";

describe("the registry", () => {
  it("names every KPI and chart in the contract", () => {
    for (const def of HOME_KPI_DEFINITIONS) expect(HOME_KPI_LABELS[def.id], def.id).toBeTruthy();
    for (const id of HOME_CHART_IDS) expect(HOME_CHART_LABELS[id], id).toBeTruthy();
  });

  it("takes unit, kind and capability from the contract rather than repeating them", () => {
    for (const def of HOME_KPI_DEFINITIONS) {
      const entry = homeKpiEntry(def.id);
      expect(entry.definition).toBe(HOME_KPI_DEFINITIONS.find((d) => d.id === def.id));
      expect(entry.money).toBe(def.unit === "pence");
      expect(entry.now).toBe(def.kind === "balance");
    }
  });

  it("marks money charts from the contract", () => {
    expect(homeChartEntry("moneyPipeline").money).toBe(true);
    expect(homeChartEntry("sellThroughByDepartment").money).toBe(false);
  });

  it("orders every block exactly once, in both orders", () => {
    expect([...HOME_BLOCK_ORDER].sort()).toEqual([...HOME_BLOCK_IDS].sort());
    expect([...HOME_CLERK_BLOCK_ORDER].sort()).toEqual([...HOME_BLOCK_IDS].sort());
    for (const id of HOME_BLOCK_IDS) expect(HOME_BLOCK_DEFINITIONS[id].id).toBe(id);
  });

  it("only gives header actions to roles that exist", () => {
    for (const role of Object.keys(HOME_HEADER_ACTIONS)) {
      expect(userStaffRoles as readonly string[]).toContain(role);
    }
  });
});

describe("agreement with the metrics API", () => {
  it.each(userStaffRoles)("%s is shown exactly what the API plans for it", (role) => {
    const plan = planHomeMetrics([role]);
    const m = buildHomeModel(session(role), STATE, fakeLoaders().loaders);
    const band = m.blocks.find((b) => b.id === "kpiBand");
    expect(band?.tiles.map((t) => t.id) ?? []).toEqual(plan.kpiIds);
    const row = m.blocks.find((b) => b.id === "chartsRow");
    // By sale swaps one chart for another; the 30-day default keeps the line.
    expect(row?.charts.map((c) => c.id) ?? []).toEqual(
      plan.chartIds.filter((id) => id !== "salesColumns"),
    );
  });

  it("derives sets from the one table the API reads", () => {
    expect(Object.keys(HOME_ROLE_SETS).sort()).toEqual([...userStaffRoles].sort());
  });
});
