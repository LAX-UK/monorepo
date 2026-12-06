import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: async () => null,
}));
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => fetchMock(...args),
}));

const { refundBlockedCaptureResultAction, reinstateBlockedCaptureResultAction } = await import(
  "./admin-blocked-capture"
);

const REASON = "Buyer paid twice, refunding the duplicate payment.";
const ok = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
const keyOf = (call: number) =>
  (fetchMock.mock.calls[call]?.[1] as { headers: Record<string, string> }).headers[
    "Idempotency-Key"
  ];

describe("blocked capture actions", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(ok);
  });

  it("send the dialog's idempotency key with a refund and a reinstatement", async () => {
    await refundBlockedCaptureResultAction("pay-1", {
      reason: REASON,
      idempotencyKey: "dialog-key-1",
    });
    await reinstateBlockedCaptureResultAction("pay-1", { idempotencyKey: "dialog-key-2" });

    expect(keyOf(0)).toBe("dialog-key-1");
    expect(keyOf(1)).toBe("dialog-key-2");
  });

  it("still make a key when the caller sends none", async () => {
    await refundBlockedCaptureResultAction("pay-1", { reason: REASON });

    expect(keyOf(0)).toMatch(/\S{8,}/);
  });
});
