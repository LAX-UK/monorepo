import { beforeEach, describe, expect, it, vi } from "vitest";

const xeroSync = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: async () => null,
  assertAdminCapabilityForRedirect: async () => ({ ok: true }),
}));
vi.mock("@/lib/data/write-container.server", () => ({
  getWriteContainer: () => ({ adminPayments: { xeroSync } }),
}));
vi.mock("@/lib/auth/step-up/staff-step-up.server", () => ({ redirectToStaffReauth: vi.fn() }));

const { adminPaymentXeroSyncResultAction } = await import("./admin-payments");

describe("Xero sync and a stale staff sign-in", () => {
  beforeEach(() => xeroSync.mockReset());

  it("returns step_up_required so the panel asks the person to sign in again", async () => {
    xeroSync.mockResolvedValue({
      ok: false,
      status: 403,
      message: "Recent sign-in required",
      code: "step_up_required",
    });
    expect(await adminPaymentXeroSyncResultAction("pay_1")).toEqual({
      ok: false,
      error: "Recent sign-in required",
      status: 403,
      errorCode: "step_up_required",
    });
  });

  it("keeps the API's message for any other failure", async () => {
    xeroSync.mockResolvedValue({ ok: false, status: 502, message: "Xero is down" });
    expect(await adminPaymentXeroSyncResultAction("pay_1")).toMatchObject({
      ok: false,
      error: "Xero is down",
    });
  });
});
