import { describe, expect, it } from "vitest";
import { HOME_FORBIDDEN, homeReady } from "./home-load";
import { buildHomeModel } from "./home-model";
import { buildHomeHref } from "./home-url-state";
import { STATE, failing, fakeLoaders, session } from "./home.test-support";

const model = (roles: Parameters<typeof session>, state = STATE) =>
  buildHomeModel(session(...roles), state, fakeLoaders().loaders);

const kpis = (m: ReturnType<typeof model>) =>
  m.blocks.find((b) => b.id === "kpiBand")?.tiles.map((t) => t.label) ?? [];
const charts = (m: ReturnType<typeof model>) =>
  m.blocks.find((b) => b.id === "chartsRow")?.charts.map((c) => c.label) ?? [];
const ids = (m: ReturnType<typeof model>) => m.blocks.map((b) => b.id);

describe("each role's Home (the design's role table)", () => {
  it("Administrator", () => {
    const m = model(["administrator"]);
    expect(kpis(m)).toEqual(["Hammer total", "Sell-through", "Unpaid over 7 days", "Payouts due"]);
    expect(charts(m)).toEqual([
      "Sales performance",
      "Sell-through and bidding by department",
      "Money pipeline",
    ]);
    expect(m.headerAction).toMatchObject({ label: "New sale" });
    expect(m.money).toBe(true);
    expect(ids(m)).toEqual([
      "liveStrip",
      "kpiBand",
      "chartsRow",
      "needsYou",
      "assigned",
      "today",
      "sales",
    ]);
  });

  it("Sales manager", () => {
    const m = model(["sales_manager"]);
    expect(kpis(m)).toEqual(["Lots sold", "Sell-through", "Bidders approved", "Bids per lot"]);
    expect(charts(m)).toEqual([
      "Registrations and approvals",
      "Sell-through and bidding by department",
    ]);
    expect(m.headerAction).toMatchObject({ label: "New sale" });
  });

  it("Saleroom clerk: no money, tonight only, no header action, Today after the KPIs", () => {
    const m = model(["saleroom_clerk"]);
    expect(kpis(m)).toEqual([
      "Lots tonight",
      "Bidders registered",
      "Telephone lines",
      "Absentee bids",
    ]);
    expect(charts(m)).toEqual(["Where tonight's bidding is", "Registrations and approvals"]);
    expect(m.periodSwitch).toBe(false);
    expect(m.headerAction).toBeNull();
    expect(m.money).toBe(false);
    expect(ids(m).slice(0, 3)).toEqual(["liveStrip", "kpiBand", "today"]);
    expect(m.blocks[0]).toMatchObject({ id: "liveStrip", variant: "full", showHammer: false });
  });

  it.each(["specialist", "cataloguer"] as const)("%s", (role) => {
    const m = model([role]);
    expect(kpis(m)).toEqual([
      "Consignments received",
      "Lots published",
      "Sell-through",
      "Days to decide",
    ]);
    expect(charts(m)).toEqual(["Sell-through by sale", "Consignments funnel"]);
    expect(m.money).toBe(false);
  });

  it("offers New lot only to a role the lot form lets in", () => {
    expect(model(["cataloguer"]).headerAction).toMatchObject({ label: "New lot" });
    // A specialist cannot create lots, so the action is left out rather than offered and refused.
    expect(model(["specialist"]).headerAction).toBeNull();
  });

  it("Client services", () => {
    const m = model(["client_services"]);
    expect(kpis(m)).toEqual([
      "Messages answered",
      "Reply time",
      "Onboarding issues",
      "Registrations approved",
    ]);
    expect(m.headerAction).toMatchObject({ label: "Open inbox" });
    expect(m.blocks[0]).toMatchObject({ id: "liveStrip", variant: "quiet" });
  });

  it("Finance", () => {
    const m = model(["finance"]);
    expect(kpis(m)).toEqual(["Collected", "Unpaid over 7 days", "Payouts due", "Refunded"]);
    expect(charts(m)).toEqual(["Cash in and out", "Money pipeline", "Unpaid invoices by age"]);
    expect(m.headerAction).toMatchObject({ label: "Review payments" });
    expect(m.blocks[0]).toMatchObject({ id: "liveStrip", variant: "quiet", showHammer: true });
  });

  it("Fulfilment", () => {
    const m = model(["fulfilment"]);
    expect(kpis(m)).toEqual(["To dispatch", "Collections today", "Delivered", "Sale to delivered"]);
    expect(charts(m)).toEqual(["Dispatch and collection by day", "Waiting by age"]);
    expect(m.headerAction).toMatchObject({ label: "Open fulfilment" });
  });

  it("Compliance", () => {
    const m = model(["compliance"]);
    expect(kpis(m)).toEqual([
      "Source of funds open",
      "AML matches",
      "Data requests open",
      "Days to clear",
    ]);
    expect(charts(m)).toEqual(["Cases opened and closed", "Open cases by age"]);
    expect(m.headerAction).toMatchObject({ label: "Review source of funds" });
  });
});

describe("Read-only", () => {
  const m = model(["read_only"]);

  it("sees the house, marked View only, with nothing to act on", () => {
    expect(m.viewOnly).toBe(true);
    expect(m.headerAction).toBeNull();
    expect(ids(m)).not.toContain("assigned");
    expect(m.blocks.every((b) => b.viewOnly)).toBe(true);
    expect(m.blocks.find((b) => b.id === "needsYou")).toMatchObject({ scope: "everyone" });
  });

  it("gets counts and rates, never money (H10)", () => {
    expect(m.money).toBe(false);
    expect(kpis(m)).toEqual(["Sell-through", "Lots sold", "Bidders approved", "Bids per lot"]);
    expect(charts(m)).toEqual(["Sell-through and bidding by department"]);
    const band = m.blocks.find((b) => b.id === "kpiBand");
    expect(band?.tiles.some((t) => t.money)).toBe(false);
  });

  it("is not View only when it is one of two roles", () => {
    expect(model(["read_only", "finance"]).viewOnly).toBe(false);
  });
});

describe("the money rule", () => {
  it("never lets a money KPI or chart through without finance.read", () => {
    for (const role of [
      "sales_manager",
      "saleroom_clerk",
      "specialist",
      "cataloguer",
      "client_services",
      "fulfilment",
      "compliance",
      "read_only",
    ] as const) {
      const m = model([role]);
      expect(m.money, role).toBe(false);
      const band = m.blocks.find((b) => b.id === "kpiBand");
      const row = m.blocks.find((b) => b.id === "chartsRow");
      expect(band?.tiles.some((t) => t.money) ?? false, role).toBe(false);
      expect(row?.charts.some((c) => c.money) ?? false, role).toBe(false);
      const strip = m.blocks.find((b) => b.id === "liveStrip");
      expect(strip && "showHammer" in strip && strip.showHammer, role).toBe(false);
    }
  });

  it("swaps a money KPI for its count", () => {
    // A sales manager has no finance.read, so Hammer total is given as Lots sold.
    const m = model(["sales_manager"]);
    expect(kpis(m)).not.toContain("Hammer total");
    expect(kpis(m)).toContain("Lots sold");
  });
});

describe("several roles", () => {
  it("give the union in role order with no duplicates", () => {
    const m = model(["finance", "administrator"]);
    const labels = kpis(m);
    expect(labels).toEqual([
      "Hammer total",
      "Sell-through",
      "Unpaid over 7 days",
      "Payouts due",
      "Collected",
      "Refunded",
    ]);
    expect(new Set(labels).size).toBe(labels.length);
    const chartLabels = charts(m);
    expect(new Set(chartLabels).size).toBe(chartLabels.length);
    expect(chartLabels).toContain("Cash in and out");
    expect(chartLabels).toContain("Unpaid invoices by age");
  });

  it("is the same whatever order the roles arrive in", () => {
    expect(kpis(model(["compliance", "finance"]))).toEqual(kpis(model(["finance", "compliance"])));
  });

  it("takes the header action of the first role, in the canonical order", () => {
    expect(model(["finance", "administrator"]).headerAction?.label).toBe("New sale");
    expect(model(["finance", "fulfilment"]).headerAction?.label).toBe("Review payments");
  });

  it("keeps the usual order unless the person is only a clerk", () => {
    expect(ids(model(["saleroom_clerk", "finance"]))[2]).toBe("chartsRow");
  });

  it("shows the period switch when any role has a period figure", () => {
    expect(model(["saleroom_clerk", "finance"]).periodSwitch).toBe(true);
  });
});

describe("a person with no staff role", () => {
  it("has an empty Home", () => {
    const m = model([]);
    expect(m.blocks).toEqual([]);
    expect(m.headerAction).toBeNull();
  });
});

describe("the period", () => {
  it("swaps the hammer line for the columns under By sale", () => {
    const sale = model(["administrator"], { period: "sale", dept: "all", salesDept: "all" });
    expect(charts(sale)).toContain("Hammer per sale, last 8 closed");
    expect(charts(sale)).not.toContain("Sales performance");
  });
});

describe("loaders", () => {
  it("a failing loader marks only its own block", async () => {
    const { loaders } = fakeLoaders({ summary: failing });
    const m = buildHomeModel(session("administrator"), STATE, loaders);
    const results = Object.fromEntries(
      await Promise.all(m.blocks.map(async (b) => [b.id, (await b.load()).status] as const)),
    );
    expect(results).toEqual({
      liveStrip: "ready",
      kpiBand: "ready",
      chartsRow: "ready",
      needsYou: "unavailable",
      assigned: "unavailable",
      today: "ready",
      sales: "ready",
    });
  });

  it("a loader that throws is an unavailable block, not a broken page", async () => {
    const { loaders } = fakeLoaders({
      today: () => Promise.reject(new Error("boom")),
    });
    const m = buildHomeModel(session("administrator"), STATE, loaders);
    const today = m.blocks.find((b) => b.id === "today");
    expect((await today?.load())?.status).toBe("unavailable");
    expect((await m.blocks[1]?.load())?.status).toBe("ready");
  });

  it("passes a refusal through as forbidden", async () => {
    const { loaders } = fakeLoaders({ metrics: async () => HOME_FORBIDDEN });
    const m = buildHomeModel(session("finance"), STATE, loaders);
    const band = m.blocks.find((b) => b.id === "kpiBand");
    expect(await band?.load()).toEqual({ status: "forbidden" });
  });

  it("reads each source once for the blocks that share it", async () => {
    const { loaders, calls } = fakeLoaders();
    const m = buildHomeModel(session("administrator"), STATE, loaders);
    await Promise.all(m.blocks.map((b) => b.load()));
    await Promise.all(m.blocks.map((b) => b.load()));
    expect(calls).toEqual({ metrics: 1, summary: 1, today: 1, sales: 1, liveCount: 0 });
  });

  it("gives the live strip its own count-only read, once, apart from the sales read", async () => {
    const { loaders, calls } = fakeLoaders({ liveCount: async () => homeReady(3) });
    const m = buildHomeModel(session("administrator"), STATE, loaders);
    const strip = m.blocks.find((b) => b.id === "liveStrip");
    if (strip?.id !== "liveStrip") throw new Error("no live strip");
    expect(await strip.liveCount()).toEqual({ status: "ready", data: 3 });
    await strip.liveCount();
    expect(calls.sales).toBe(0);
  });

  it("reads nothing until a block loads", () => {
    const { loaders, calls } = fakeLoaders();
    buildHomeModel(session("administrator"), STATE, loaders);
    expect(calls).toEqual({ metrics: 0, summary: 0, today: 0, sales: 0, liveCount: 0 });
  });

  it("asks the metrics endpoint for the chosen period and department", async () => {
    const seen: unknown[] = [];
    const { loaders } = fakeLoaders({
      metrics: async (s) => {
        seen.push(s);
        return homeReady({} as never);
      },
    });
    const state = { period: "7d", dept: "watches-clocks", salesDept: "all" } as const;
    const m = buildHomeModel(session("administrator"), state, loaders);
    await m.blocks.find((b) => b.id === "kpiBand")?.load();
    expect(seen).toEqual([state]);
  });
});

describe("links", () => {
  it("builds Home links from the same state the model reads", () => {
    expect(buildHomeHref({ period: "7d", dept: "watches-clocks" })).toBe(
      "/admin?period=7d&dept=watches-clocks",
    );
  });
});

describe("the sales blocks' reads", () => {
  const sale = (saleId: string, department: string, live = false) =>
    ({ saleId, department, live: live ? { bids: 1, bidders: 1 } : null }) as never;
  const salesRead = {
    rows: [sale("a", "paintings", true), sale("b", "paintings"), sale("c", "motor-cars")],
    total: 9,
    live: 4,
    departments: [
      { slug: "motor-cars", count: 4 },
      { slug: "paintings", count: 5 },
    ],
  };

  it("asks the Sales block for the department the URL chose, and the strip for every one", async () => {
    const asked: Array<[number, string]> = [];
    const { loaders } = fakeLoaders({
      sales: async (limit, department) => {
        asked.push([limit, department]);
        return homeReady(salesRead);
      },
    });
    const m = buildHomeModel(
      session("administrator"),
      { ...STATE, salesDept: "paintings" },
      loaders,
    );
    await Promise.all(m.blocks.map((b) => b.load()));
    expect(asked.sort()).toEqual([
      [5, "all"],
      [5, "paintings"],
    ]);
  });

  it("shares one read between the strip and Sales while no department is chosen", async () => {
    const { loaders, calls } = fakeLoaders();
    const m = buildHomeModel(session("administrator"), STATE, loaders);
    await Promise.all(m.blocks.map((b) => b.load()));
    expect(calls.sales).toBe(1);
  });

  it("falls back to every department's sales when the chosen one has none", async () => {
    const { loaders } = fakeLoaders({
      sales: async (_limit, department) =>
        homeReady(
          department === "all"
            ? salesRead
            : { rows: [], total: 9, live: 1, departments: salesRead.departments },
        ),
    });
    const m = buildHomeModel(
      session("administrator"),
      { ...STATE, salesDept: "jewellery" },
      loaders,
    );
    const block = m.blocks.find((b) => b.id === "sales");
    expect(await block?.load()).toEqual({ status: "ready", data: salesRead });
  });

  it("gives the strip only the live rows and the sales read's count of live sales", async () => {
    const { loaders } = fakeLoaders({
      sales: async () => homeReady(salesRead),
    });
    const m = buildHomeModel(session("administrator"), STATE, loaders);
    const strip = await m.blocks.find((b) => b.id === "liveStrip")?.load();
    expect(strip).toMatchObject({ status: "ready", data: { liveSales: 4 } });
    expect(
      strip?.status === "ready" && (strip.data as unknown as { rows: unknown[] }).rows,
    ).toHaveLength(1);
  });

  it("keeps the strip and its count when the summary fails", async () => {
    const { loaders } = fakeLoaders({ sales: async () => homeReady(salesRead), summary: failing });
    const m = buildHomeModel(session("administrator"), STATE, loaders);
    const strip = await m.blocks.find((b) => b.id === "liveStrip")?.load();
    expect(strip).toMatchObject({ status: "ready", data: { liveSales: 4 } });
  });

  it("says who may create sales, and carries the URL state to the Sales block", () => {
    const state = { ...STATE, period: "7d", salesDept: "paintings" } as const;
    const salesOf = (...roles: Parameters<typeof session>) =>
      buildHomeModel(session(...roles), state, fakeLoaders().loaders).blocks.find(
        (b) => b.id === "sales",
      );
    expect(salesOf("administrator")).toMatchObject({ canCreate: true, state, rows: 5 });
    expect(salesOf("read_only")).toMatchObject({ canCreate: false });
    expect(salesOf("finance")).toMatchObject({ canCreate: false });
  });
});
