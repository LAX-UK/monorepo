import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ deny: vi.fn(), updateBidLimit: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: mocks.deny,
}));
vi.mock("@/lib/data/write-container.server", () => ({
  getWriteContainer: () => ({
    adminSaleRegistrations: { updateBidLimit: mocks.updateBidLimit },
  }),
}));

const { adminSetSaleRegistrationBidLimitResultAction } = await import("./admin-sale-registrations");
const { SALES_ACCESS } = await import("@/lib/navigation/staff-nav-access");

const ids = {
  saleId: "6d0f1c7e-0d6f-4a53-9c43-3b1f2f0a1c11",
  registrationId: "7e1a2d8f-1e70-4b64-8d54-4c2a3a1b2d22",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.deny.mockResolvedValue(null);
  mocks.updateBidLimit.mockResolvedValue({ ok: true });
});

describe("adminSetSaleRegistrationBidLimitResultAction", () => {
  it.each([50000, null])("sends %s for someone with the route's permission", async (bidLimit) => {
    expect(await adminSetSaleRegistrationBidLimitResultAction({ ...ids, bidLimit })).toEqual({
      ok: true,
    });
    expect(mocks.deny).toHaveBeenCalledWith(SALES_ACCESS);
    expect(mocks.updateBidLimit).toHaveBeenCalledWith(ids.saleId, ids.registrationId, bidLimit);
  });

  it.each([0, -5, 250.5, 1e13, "100", undefined])("refuses %s", async (bidLimit) => {
    const result = await adminSetSaleRegistrationBidLimitResultAction({ ...ids, bidLimit });

    expect(result.ok).toBe(false);
    expect(mocks.updateBidLimit).not.toHaveBeenCalled();
  });

  it("sends nothing without permission", async () => {
    mocks.deny.mockResolvedValue({ ok: false, error: "Not allowed" });

    await adminSetSaleRegistrationBidLimitResultAction({ ...ids, bidLimit: 100 });

    expect(mocks.updateBidLimit).not.toHaveBeenCalled();
  });

  it("passes the API's refusal, status and code back", async () => {
    mocks.updateBidLimit.mockResolvedValue({
      ok: false,
      status: 409,
      code: "registration_not_approved",
      body: { error: "Only approved registrations can update bid limits" },
    });

    expect(await adminSetSaleRegistrationBidLimitResultAction({ ...ids, bidLimit: 100 })).toEqual({
      ok: false,
      error: "Only approved registrations can update bid limits",
      status: 409,
      errorCode: "registration_not_approved",
    });
  });
});
