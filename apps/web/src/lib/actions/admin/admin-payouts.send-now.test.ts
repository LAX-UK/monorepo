import { beforeEach, describe, expect, it, vi } from "vitest";

const authedServerFetch = vi.fn();
const denyUnlessAdminCapability = vi.fn();

vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => authedServerFetch(...args),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: (...args: unknown[]) => denyUnlessAdminCapability(...args),
}));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: (_name: string, run: () => unknown) => run(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { adminSendPayoutNowResultAction } = await import("./admin-payouts");

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("adminSendPayoutNowResultAction", () => {
  beforeEach(() => {
    authedServerFetch.mockReset();
    denyUnlessAdminCapability.mockReset().mockResolvedValue(null);
  });

  it("posts the confirmed net and the note with the dialog's idempotency key", async () => {
    authedServerFetch.mockResolvedValue(json(200, { data: {} }));

    const result = await adminSendPayoutNowResultAction("p1", {
      expectedNetAmount: "480.00",
      note: "  Cleared today  ",
      idempotencyKey: "send-now-dialog-key-1",
    });

    expect(result.ok).toBe(true);
    const [path, init] = authedServerFetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/admin/payouts/p1/send-now");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ expectedNetAmount: "480.00", note: "Cleared today" }));
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "send-now-dialog-key-1",
    );
  });

  it("leaves the note out when there is none", async () => {
    authedServerFetch.mockResolvedValue(json(200, { data: {} }));

    await adminSendPayoutNowResultAction("p1", { expectedNetAmount: "480.00", note: "  " });

    const [, init] = authedServerFetch.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(JSON.stringify({ expectedNetAmount: "480.00" }));
  });

  it("does nothing for a person without finance access", async () => {
    denyUnlessAdminCapability.mockResolvedValue({ ok: false, error: "Forbidden" });

    const result = await adminSendPayoutNowResultAction("p1", { expectedNetAmount: "480.00" });

    expect(result).toEqual({ ok: false, error: "Forbidden" });
    expect(authedServerFetch).not.toHaveBeenCalled();
  });

  it.each(["", "abc", "£480"])("refuses an amount %j before calling the API", async (amount) => {
    const result = await adminSendPayoutNowResultAction("p1", { expectedNetAmount: amount });

    expect(result.ok).toBe(false);
    expect(authedServerFetch).not.toHaveBeenCalled();
  });

  it("keeps the API's own words and its reason when it refuses", async () => {
    authedServerFetch.mockResolvedValue(
      json(409, { error: "already_in_flight", message: "Already being paid by Sam Reid." }),
    );

    const result = await adminSendPayoutNowResultAction("p1", { expectedNetAmount: "480.00" });

    expect(result).toMatchObject({
      ok: false,
      error: "Already being paid by Sam Reid.",
      errorCode: "already_in_flight",
      status: 409,
    });
  });

  it("does not claim nothing was sent when a refusal carries no message", async () => {
    authedServerFetch.mockResolvedValue(json(409, {}));

    const result = await adminSendPayoutNowResultAction("p1", { expectedNetAmount: "480.00" });

    expect(result).toMatchObject({
      ok: false,
      error: "The payout could not be sent. Check the payout before trying again.",
    });
    expect(result.ok ? "" : result.error).not.toMatch(/nothing was sent/i);
  });

  it("tells a repeat that arrived while the first press is still running to check the payout", async () => {
    authedServerFetch.mockResolvedValue(
      json(409, {
        error: "This request is already being processed",
        code: "idempotency_in_progress",
      }),
    );

    const result = await adminSendPayoutNowResultAction("p1", { expectedNetAmount: "480.00" });

    expect(result).toMatchObject({
      ok: false,
      error:
        "This payment is already being processed. Check the payout before doing anything else.",
      errorCode: "idempotency_in_progress",
    });
  });

  it("does not claim nothing was sent after a server error", async () => {
    authedServerFetch.mockResolvedValue(json(500, { error: "boom" }));

    const result = await adminSendPayoutNowResultAction("p1", { expectedNetAmount: "480.00" });

    expect(result).toMatchObject({
      ok: false,
      error: "We couldn't confirm what happened. Check the payout before trying again.",
      status: 500,
    });
  });

  it("hands a lapsed sign-in back as the step-up code", async () => {
    authedServerFetch.mockResolvedValue(
      json(403, { error: "Recent sign-in required", code: "step_up_required" }),
    );

    const result = await adminSendPayoutNowResultAction("p1", { expectedNetAmount: "480.00" });

    expect(result).toMatchObject({ ok: false, errorCode: "step_up_required" });
  });
});
