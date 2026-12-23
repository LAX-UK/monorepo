import { DEPARTMENTS } from "@auction/domain";
import { userStaffRoles } from "@auction/types";
import { describe, expect, it } from "vitest";
import { homeMetricsSchema } from "./admin-home-metrics-response.js";
import {
  HOME_CHART_DEFINITIONS,
  HOME_CHART_IDS,
  HOME_DEPARTMENT_SLUGS,
  HOME_KPI_DEFINITIONS,
  HOME_ROLE_SETS,
  homeKpiDefinition,
  homeMetricsQuerySchema,
  planHomeMetrics,
} from "./admin-home-metrics.js";

describe("home metrics query", () => {
  it("defaults to 30 days and every department", () => {
    expect(homeMetricsQuerySchema.parse({})).toEqual({ period: "30d", dept: "all" });
  });

  it("accepts each period and each department, and nothing else", () => {
    for (const period of ["7d", "30d", "90d", "sale"]) {
      expect(homeMetricsQuerySchema.parse({ period }).period).toBe(period);
    }
    for (const dept of HOME_DEPARTMENT_SLUGS) {
      expect(homeMetricsQuerySchema.parse({ dept }).dept).toBe(dept);
    }
    expect(homeMetricsQuerySchema.safeParse({ period: "14d" }).success).toBe(false);
    expect(homeMetricsQuerySchema.safeParse({ dept: "pottery" }).success).toBe(false);
  });

  it("takes departments from the one registry, in its order", () => {
    expect(HOME_DEPARTMENT_SLUGS).toEqual(DEPARTMENTS.map((d) => d.slug));
  });
});

describe("home metrics registry", () => {
  it("declares every KPI of every role set, once", () => {
    const ids = HOME_KPI_DEFINITIONS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const role of userStaffRoles) {
      const set = HOME_ROLE_SETS[role];
      expect(set.kpis, role).toHaveLength(4);
      for (const id of set.kpis) expect(ids).toContain(id);
      for (const chart of set.charts) expect(HOME_CHART_IDS).toContain(chart);
    }
  });

  it("gives a money KPI a count to stand in for it unless only finance staff are ever shown it", () => {
    const withoutFinance = userStaffRoles.filter((r) => r !== "administrator" && r !== "finance");
    for (const def of HOME_KPI_DEFINITIONS) {
      if (def.unit !== "pence") {
        expect(def.countFallback, def.id).toBeUndefined();
        continue;
      }
      if (def.countFallback) {
        expect(homeKpiDefinition(def.countFallback).unit).not.toBe("pence");
      } else {
        for (const role of withoutFinance) {
          expect(HOME_ROLE_SETS[role].kpis as readonly string[], `${role} ${def.id}`).not.toContain(
            def.id,
          );
        }
      }
    }
  });

  it("marks a rise as bad for payouts due, unpaid, to dispatch, open cases and the days measures", () => {
    const bad = HOME_KPI_DEFINITIONS.filter((d) => !d.riseIsGood).map((d) => d.id);
    expect(bad.sort()).toEqual(
      [
        "unpaid_over_7_days",
        "unpaid_invoices_over_7_days",
        "payouts_due",
        "payouts_due_count",
        "to_dispatch",
        "days_to_decide",
        "sale_to_delivered",
        "refunded",
        "reply_time",
        "onboarding_issues",
        "source_of_funds_open",
        "aml_matches",
        "data_requests_open",
        "days_to_clear",
      ].sort(),
    );
  });

  it("flags every chart that carries money as needing finance.read", () => {
    const money = HOME_CHART_DEFINITIONS.filter((c) => c.money).map((c) => c.id);
    expect(money.sort()).toEqual(
      [
        "salesPerformance",
        "salesColumns",
        "moneyPipeline",
        "cashInOut",
        "unpaidInvoicesByAge",
      ].sort(),
    );
  });
});

describe("planHomeMetrics", () => {
  const ids = (roles: Parameters<typeof planHomeMetrics>[0]) => planHomeMetrics(roles).kpiIds;

  it("gives the administrator hammer, sell-through, unpaid over 7 days and payouts due", () => {
    const plan = planHomeMetrics(["administrator"]);
    expect(plan.money).toBe(true);
    expect(plan.kpiIds).toEqual([
      "hammer_total",
      "sell_through",
      "unpaid_over_7_days",
      "payouts_due",
    ]);
    expect(plan.chartIds).toEqual([
      "salesPerformance",
      "salesColumns",
      "sellThroughByDepartment",
      "moneyPipeline",
    ]);
  });

  it("gives each role the four figures in the approved role table, in order", () => {
    const table: Record<string, string[]> = {
      administrator: ["hammer_total", "sell_through", "unpaid_over_7_days", "payouts_due"],
      sales_manager: ["hammer_total", "sell_through", "bidders_approved", "bids_per_lot"],
      saleroom_clerk: ["lots_tonight", "bidders_registered", "telephone_lines", "absentee_bids"],
      specialist: ["consignments_received", "lots_published", "sell_through", "days_to_decide"],
      cataloguer: ["consignments_received", "lots_published", "sell_through", "days_to_decide"],
      client_services: [
        "messages_answered",
        "reply_time",
        "onboarding_issues",
        "registrations_approved",
      ],
      finance: ["cash_in", "unpaid_over_7_days", "payouts_due", "refunded"],
      fulfilment: ["to_dispatch", "collections_today", "delivered", "sale_to_delivered"],
      compliance: ["source_of_funds_open", "aml_matches", "data_requests_open", "days_to_clear"],
    };
    for (const [role, expected] of Object.entries(table)) {
      const roles = [role] as Parameters<typeof planHomeMetrics>[0];
      // Without finance access a money tile becomes its count, so check the registry set itself.
      expect(HOME_ROLE_SETS[role as keyof typeof HOME_ROLE_SETS].kpis, role).toEqual(expected);
      if (["administrator", "finance"].includes(role)) expect(ids(roles), role).toEqual(expected);
    }
  });

  it("swaps the sales manager's hammer total for lots sold without finance access", () => {
    expect(ids(["sales_manager"])).toEqual([
      "lots_sold",
      "sell_through",
      "bidders_approved",
      "bids_per_lot",
    ]);
  });

  it("gives Read-only the administrator's set, or counts and rates without finance access", () => {
    expect(HOME_ROLE_SETS.read_only.kpis).toEqual(HOME_ROLE_SETS.administrator.kpis);
    expect(ids(["read_only"])).toEqual([
      "sell_through",
      "lots_sold",
      "bidders_approved",
      "bids_per_lot",
    ]);
    const withFinance = planHomeMetrics(["read_only", "finance"]);
    expect(withFinance.money).toBe(true);
    expect(withFinance.roleKpis.find((r) => r.role === "read_only")?.kpiIds).toEqual([
      "hammer_total",
      "sell_through",
      "unpaid_over_7_days",
      "payouts_due",
    ]);
  });

  it("registers a KPI without data as not yet available, and every other one as available", () => {
    const pending = HOME_KPI_DEFINITIONS.filter((d) => "notYetAvailable" in d).map((d) => d.id);
    expect(pending.sort()).toEqual(
      ["lots_published", "reply_time", "onboarding_issues", "data_requests_open"].sort(),
    );
  });

  it("gives a clerk tonight's figures, none of them money", () => {
    for (const id of ids(["saleroom_clerk"])) {
      const def = homeKpiDefinition(id);
      expect(def.window).toBe("tonight");
      expect(def.unit).not.toBe("pence");
    }
  });

  it("swaps money for counts, and drops money charts, without finance.read", () => {
    for (const role of userStaffRoles) {
      if (role === "administrator" || role === "finance") continue;
      const plan = planHomeMetrics([role]);
      expect(plan.money, role).toBe(false);
      for (const id of plan.kpiIds)
        expect(homeKpiDefinition(id).unit, `${role} ${id}`).not.toBe("pence");
      const money = HOME_CHART_DEFINITIONS.filter((c) => c.money).map((c) => c.id);
      for (const chart of plan.chartIds) expect(money, `${role} ${chart}`).not.toContain(chart);
    }
    expect(planHomeMetrics(["read_only"]).chartIds).toEqual(["sellThroughByDepartment"]);
  });

  it("gives the union for several roles, each KPI once, in role order", () => {
    const plan = planHomeMetrics(["fulfilment", "finance"]);
    expect(plan.roles).toEqual(["finance", "fulfilment"]);
    expect(plan.kpiIds).toEqual([
      "cash_in",
      "unpaid_over_7_days",
      "payouts_due",
      "refunded",
      "to_dispatch",
      "collections_today",
      "delivered",
      "sale_to_delivered",
    ]);
    const both = planHomeMetrics(["administrator", "finance"]);
    expect(both.kpiIds.filter((id) => id === "payouts_due")).toHaveLength(1);
    expect(both.roleKpis.map((r) => r.role)).toEqual(["administrator", "finance"]);
  });

  it("has nothing for a person with no roles", () => {
    expect(planHomeMetrics([])).toMatchObject({ kpiIds: [], chartIds: [], money: false });
  });

  it("is the same for any order of roles", () => {
    expect(planHomeMetrics(["finance", "specialist"])).toEqual(
      planHomeMetrics(["specialist", "finance"]),
    );
  });
});

describe("home metrics response contract", () => {
  const sample = {
    period: "30d",
    department: "all",
    timeZone: "Europe/London",
    generatedAt: "2026-12-21T10:00:00.000Z",
    window: { from: "2026-11-22", to: "2026-12-21" },
    roles: [{ role: "specialist", kpiIds: ["lots_sold"] }],
    kpis: [
      {
        id: "lots_sold",
        kind: "flow",
        unit: "count",
        riseIsGood: true,
        window: "period",
        value: 12,
        comparison: { basis: "previous_period", value: null },
        series: { grain: "day", cumulative: true, points: [{ at: "2026-12-21", value: 12 }] },
      },
    ],
    charts: {},
  };

  it("accepts a response with plain integers", () => {
    expect(homeMetricsSchema.safeParse(sample).success).toBe(true);
  });

  it("refuses a fraction, a wrong zone and an unknown period", () => {
    const bad = (patch: object) => homeMetricsSchema.safeParse({ ...sample, ...patch }).success;
    expect(bad({ kpis: [{ ...sample.kpis[0], value: 12.5 }] })).toBe(false);
    expect(bad({ timeZone: "UTC" })).toBe(false);
    expect(bad({ period: "14d" })).toBe(false);
  });
});

describe("home metrics response: ATG", () => {
  const sale = { id: "s", title: "t", department: null, endedAt: "2031-07-10T18:00:00Z" };
  it("keeps the ATG flags a response carries, and leaves them off when absent", async () => {
    const { homeMetricsSaleRefSchema, homeMoneyPipelineSchema } = await import(
      "./admin-home-metrics-response.js"
    );
    expect(homeMetricsSaleRefSchema.parse({ ...sale, platform: "atg" }).platform).toBe("atg");
    expect(homeMetricsSaleRefSchema.parse(sale).platform).toBeUndefined();
    expect(() => homeMetricsSaleRefSchema.parse({ ...sale, platform: "other" })).toThrow();
    const pipeline = {
      windowDays: 30,
      fromBuyers: { invoicedPence: 0, paidPence: 0, unpaidPence: 0 },
      toSellers: { owedPence: 0, paidOutPence: 0, duePence: 0, failedPence: 0 },
    };
    expect(homeMoneyPipelineSchema.parse({ ...pipeline, atgOnly: true }).atgOnly).toBe(true);
    expect(homeMoneyPipelineSchema.parse(pipeline).atgOnly).toBeUndefined();
  });
});
