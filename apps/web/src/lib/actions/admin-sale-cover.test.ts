import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: (_name: string, fn: () => Promise<unknown>) => fn(),
}));

const denyUnlessAdminCapability = vi.fn();
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: (...args: unknown[]) => denyUnlessAdminCapability(...args),
}));

const featureLot = vi.fn();
const unfeatureLot = vi.fn();
vi.mock("@/lib/data/write-container.server", () => ({
  getWriteContainer: () => ({ adminSaleCover: { featureLot, unfeatureLot } }),
}));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => revalidatePath(p) }));
vi.mock("@/lib/actions/revalidate-admin-sale-detail", () => ({
  revalidateAdminSaleDetail: vi.fn(),
}));

import { adminFeatureLotAction, adminUnfeatureLotAction } from "@/lib/actions/admin-sale-cover";

const SALE = "11111111-1111-4111-8111-111111111111";
const LOT = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.clearAllMocks();
  denyUnlessAdminCapability.mockResolvedValue(null);
});

describe("feature and unfeature a lot", () => {
  it("needs the right to change sales and calls nothing without it", async () => {
    const denied = { ok: false, error: "No access" };
    denyUnlessAdminCapability.mockResolvedValue(denied);
    expect(await adminFeatureLotAction(SALE, LOT)).toBe(denied);
    expect(await adminUnfeatureLotAction(SALE, LOT)).toBe(denied);
    expect(featureLot).not.toHaveBeenCalled();
    expect(unfeatureLot).not.toHaveBeenCalled();
  });

  it("features a lot and refreshes the pages that show it", async () => {
    featureLot.mockResolvedValue({
      ok: true,
      data: { featuredLotIds: [LOT], rank: 1 },
      status: 200,
    });
    expect(await adminFeatureLotAction(SALE, LOT)).toMatchObject({ ok: true, data: { rank: 1 } });
    expect(featureLot).toHaveBeenCalledWith(SALE, LOT);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/sales/${SALE}/cover`);
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/lots/${LOT}`);
  });

  it("stops featuring a lot", async () => {
    unfeatureLot.mockResolvedValue({ ok: true, data: { featuredLotIds: [] }, status: 200 });
    expect(await adminUnfeatureLotAction(SALE, LOT)).toMatchObject({
      ok: true,
      data: { rank: null },
    });
    expect(unfeatureLot).toHaveBeenCalledWith(SALE, LOT);
  });

  it("passes the refusal on with its code and refreshes nothing", async () => {
    featureLot.mockResolvedValue({
      ok: false,
      message: "12 is the most. Remove one to add another.",
      status: 422,
      code: "featured_lots_invalid",
    });
    const result = await adminFeatureLotAction(SALE, LOT);
    expect(result).toMatchObject({
      ok: false,
      error: "12 is the most. Remove one to add another.",
      status: 422,
      errorCode: "featured_lots_invalid",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a missing sale or lot", async () => {
    expect(await adminFeatureLotAction("", LOT)).toMatchObject({ ok: false });
    expect(featureLot).not.toHaveBeenCalled();
  });
});
