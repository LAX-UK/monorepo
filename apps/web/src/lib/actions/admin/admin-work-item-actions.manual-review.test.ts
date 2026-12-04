import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The inbox's release and refund on a held payment run the same server actions as the payments
 * page, so these tests leave those actions real and fake only the API call and the role check.
 */
const fetchMock = vi.hoisted(() => vi.fn());
const denial = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: async () => denial.current,
}));
vi.mock("@/lib/admin/dashboard/dashboard-telemetry", () => ({
  recordDashboardTelemetry: vi.fn(),
}));
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => fetchMock(...args),
}));
vi.mock("@/lib/data/write-container.server", () => ({ getWriteContainer: () => ({}) }));
vi.mock("@/lib/auth/guards.server", () => ({ requireAuthenticatedUser: vi.fn() }));

const { executeWorkItemActionAction } = await import("./admin-work-item-actions");

const REASON = "Buyer paid twice, refunding the duplicate payment.";
const item = (action: string, notes?: string) => ({
  itemId: "payment_manual_review:payment-one",
  kind: "payment_manual_review",
  action,
  ...(notes ? { notes } : {}),
});

describe("work inbox on a payment held for manual review", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    denial.current = null;
  });

  it("calls the release endpoint the payments page calls", async () => {
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const result = await executeWorkItemActionAction(item("capture"));

    expect(result.ok).toBe(true);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/admin/payments/payment-one/capture-and-process");
  });

  it("calls the refund endpoint the payments page calls, with the reason", async () => {
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const result = await executeWorkItemActionAction(item("refund", REASON));

    expect(result.ok).toBe(true);
    const [path, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(path).toBe("/admin/payments/payment-one/refund-buyer");
    expect(JSON.parse(init.body)).toEqual({ reason: REASON });
  });

  it("sends the dialog's idempotency key to both endpoints", async () => {
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const idempotencyKey = "dialog-key-0001";

    await executeWorkItemActionAction({ ...item("capture"), idempotencyKey });
    await executeWorkItemActionAction({ ...item("refund", REASON), idempotencyKey });

    for (const call of fetchMock.mock.calls) {
      expect((call[1] as { headers: Record<string, string> }).headers["Idempotency-Key"]).toBe(
        idempotencyKey,
      );
    }
  });

  it("refuses a refund with too short a reason before calling the API", async () => {
    const result = await executeWorkItemActionAction(item("refund", "short"));

    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses staff without the permission and calls nothing", async () => {
    denial.current = { ok: false, error: "You do not have permission to do this", status: 403 };

    const release = await executeWorkItemActionAction(item("capture"));
    const refund = await executeWorkItemActionAction(item("refund", REASON));

    expect(release.ok).toBe(false);
    expect(refund.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tells staff plainly when the payment has already left manual review", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: "Payment is not in manual review" }), { status: 409 }),
    );

    const release = await executeWorkItemActionAction(item("capture"));
    const refund = await executeWorkItemActionAction(item("refund", REASON));

    for (const result of [release, refund]) {
      expect(result).toMatchObject({ ok: false, status: 409 });
      if (!result.ok) expect(result.error).toMatch(/not in manual review/i);
    }
  });
});
