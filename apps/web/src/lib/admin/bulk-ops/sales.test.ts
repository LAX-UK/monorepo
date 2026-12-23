import { describe, expect, it, vi } from "vitest";

const cancelSale = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/admin-sales", () => ({ adminBulkSalesResultAction: vi.fn() }));
vi.mock("@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations", () => ({
  adminCancelSaleResultAction: (...args: unknown[]) => cancelSale(...args),
  adminPublishSaleResultAction: vi.fn(),
}));

const { bulkCancelPreflightWarning, getSaleBulkOperations } = await import("./sales");

describe("bulkCancelPreflightWarning", () => {
  const rows = [
    { saleId: "s1", status: "draft" as const },
    { saleId: "s2", status: "active" as const },
    { saleId: "s3", status: "scheduled" as const },
  ];

  it("returns null when no liveish sales selected", () => {
    expect(bulkCancelPreflightWarning(["s1"], rows)).toBeNull();
  });

  it("warns when a live sale is selected", () => {
    expect(bulkCancelPreflightWarning(["s2"], rows)).toContain("approved registrations");
  });

  it("counts multiple liveish sales", () => {
    expect(bulkCancelPreflightWarning(["s2", "s3"], rows)).toContain("2 selected sales");
  });
});

describe("bulk sale cancel and a stale sign-in", () => {
  const cancel = () => {
    const op = getSaleBulkOperations(true).find((x) => x.id === "cancel");
    if (!op) throw new Error("no cancel operation");
    return op;
  };

  it("stops at the first stale sign-in and hands the code to the page", async () => {
    cancelSale.mockReset();
    cancelSale.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      status: 403,
      errorCode: "step_up_required",
    });
    const result = await cancel().run(["s1", "s2", "s3"], { reason: "Venue closed" });
    expect(result).toMatchObject({ ok: false, errorCode: "step_up_required" });
    expect(cancelSale).toHaveBeenCalledTimes(1);
  });

  it("still reports ordinary failures per sale", async () => {
    cancelSale.mockReset();
    cancelSale.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "x" });
    const result = await cancel().run(["s1", "s2"], { reason: "Venue closed" });
    expect(result.ok).toBe(false);
    expect((result as { errorCode?: string }).errorCode).toBeUndefined();
    expect(cancelSale).toHaveBeenCalledTimes(2);
  });
});

describe("bulk reach of the sale operations", () => {
  const targets = new Map([
    [
      "s1",
      { title: "Autumn Contemporary", status: "draft" as const, canDelete: true, atgRefusal: null },
    ],
    ["s2", { title: "Winter Prints", status: "draft" as const, canDelete: true, atgRefusal: null }],
    [
      "s3",
      {
        title: "Modern & Contemporary Prints",
        status: "draft" as const,
        canDelete: false,
        atgRefusal: "Bidding is open on ATG. Close the ATG auction first.",
      },
    ],
    [
      "s4",
      { title: "Spring Silver", status: "ended" as const, canDelete: false, atgRefusal: null },
    ],
  ]);
  const reachOf = (id: string, selected: string[]) => {
    const op = getSaleBulkOperations(true, targets).find((x) => x.id === id);
    if (!op?.reach) throw new Error(`no reach on ${id}`);
    return op.reach(selected);
  };

  it("runs publish on the drafts and names the sale that runs on ATG", () => {
    expect(reachOf("publish", ["s1", "s2", "s3"])).toEqual({
      run: ["s1", "s2"],
      skipped: [{ name: "Modern & Contemporary Prints", reason: "runs on ATG" }],
    });
  });

  it("skips ended sales for cancel and sales that cannot be deleted for delete", () => {
    expect(reachOf("cancel", ["s1", "s3", "s4"])).toEqual({
      run: ["s1"],
      skipped: [
        { name: "Modern & Contemporary Prints", reason: "runs on ATG" },
        { name: "Spring Silver", reason: "has ended or is cancelled" },
      ],
    });
    expect(reachOf("delete-drafts", ["s1", "s4"]).run).toEqual(["s1"]);
  });

  it("leaves a sale from another page to the server", () => {
    expect(reachOf("publish", ["s1", "elsewhere"])).toEqual({
      run: ["s1", "elsewhere"],
      skipped: [],
    });
  });

  it("gives copying ids no reach: it covers everything selected", () => {
    const copy = getSaleBulkOperations(true, targets).find((x) => x.id === "copy-ids");
    expect(copy?.reach).toBeUndefined();
  });
});
