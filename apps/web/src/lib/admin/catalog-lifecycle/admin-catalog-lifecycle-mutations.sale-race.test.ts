import { beforeEach, describe, expect, it, vi } from "vitest";

const adminSales = vi.hoisted(() => ({ publish: vi.fn(), unpublish: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/actions/revalidate-admin-sale-detail", () => ({
  revalidateAdminSaleDetail: vi.fn(),
}));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: async () => null,
}));
vi.mock("@/lib/data/write-container.server", () => ({
  getWriteContainer: () => ({ adminSales }),
}));

const { adminPublishSaleResultAction, adminUnpublishSaleResultAction } = await import(
  "./admin-catalog-lifecycle-mutations"
);

describe("sale actions keep the API's error code, so the page can react to a lost race", () => {
  beforeEach(() => {
    adminSales.publish.mockReset();
    adminSales.unpublish.mockReset();
  });

  it("publish forwards sale_lots_changed with its status", async () => {
    adminSales.publish.mockResolvedValue({
      ok: false,
      message: "The sale's lots changed while it was being published.",
      status: 409,
      code: "sale_lots_changed",
      body: {},
    });

    const result = await adminPublishSaleResultAction("sale-1");

    expect(result).toMatchObject({ ok: false, status: 409, errorCode: "sale_lots_changed" });
  });

  it("unpublish forwards lot_already_opened with its status", async () => {
    adminSales.unpublish.mockResolvedValue({
      ok: false,
      message: "A lot has already opened — this sale can no longer be unpublished",
      status: 409,
      code: "lot_already_opened",
      body: {},
    });

    const result = await adminUnpublishSaleResultAction("sale-1");

    expect(result).toMatchObject({ ok: false, status: 409, errorCode: "lot_already_opened" });
  });
});
