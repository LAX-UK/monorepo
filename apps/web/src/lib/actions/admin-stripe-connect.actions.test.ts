import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  deny: vi.fn(),
  connect: { sync: vi.fn(), createOnboardingLink: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => "https://example.test" }));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: (...args: unknown[]) => mocks.deny(...args),
}));
vi.mock("@/lib/data/write-container.server", () => ({
  getWriteContainer: () => ({ adminStripeConnect: mocks.connect }),
}));

const { adminSyncStripeConnectAction, adminCreateStripeConnectOnboardingLinkAction } = await import(
  "./admin-stripe-connect.actions"
);
const { PAYOUT_PROCESS_ACCESS } = await import("@/lib/navigation/staff-nav-access");

describe("admin Stripe Connect actions", () => {
  beforeEach(() => {
    mocks.deny.mockReset().mockResolvedValue(null);
    mocks.connect.sync.mockReset();
    mocks.connect.createOnboardingLink.mockReset();
  });

  it("pre-checks the same capability as the API (payout processing)", async () => {
    mocks.deny.mockResolvedValue({ ok: false, error: "Not allowed" });
    const sync = await adminSyncStripeConnectAction("le_1");
    const link = await adminCreateStripeConnectOnboardingLinkAction("le_1", "individual");
    expect(mocks.deny).toHaveBeenCalledWith(PAYOUT_PROCESS_ACCESS);
    expect(mocks.deny).toHaveBeenCalledTimes(2);
    expect(sync).toMatchObject({ ok: false, error: "Not allowed" });
    expect(link).toMatchObject({ ok: false, error: "Not allowed" });
    expect(mocks.connect.sync).not.toHaveBeenCalled();
    expect(mocks.connect.createOnboardingLink).not.toHaveBeenCalled();
  });

  it("returns the URL on success", async () => {
    mocks.connect.createOnboardingLink.mockResolvedValue({
      ok: true,
      status: 200,
      data: { url: "https://connect.example/x" },
    });
    expect(await adminCreateStripeConnectOnboardingLinkAction("le_1", "individual")).toEqual({
      ok: true,
      data: { url: "https://connect.example/x" },
    });
  });
});
