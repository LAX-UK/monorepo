import { STAFF_STEP_UP_REQUIRED } from "@auction/identity-contracts/staff-step-up";
import { beforeEach, describe, expect, it, vi } from "vitest";

const deny = vi.fn();
const fetcher = vi.fn();
const revalidate = vi.fn();
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: (...args: unknown[]) => deny(...args),
}));
vi.mock("@/lib/data/http/authed-fetch.server", () => ({
  authedServerFetch: (...args: unknown[]) => fetcher(...args),
}));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: (_name: string, fn: () => unknown) => fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidate(...args) }));

import { PLATFORM_ADMIN_ACCESS, SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { changeBidCeilingAction } from "./bid-ceiling.actions";

const LOT = "d0000000-0000-4000-8000-0000000000a1";
const VIEW = {
  override: "200000000.00",
  effective: "200000000.00",
  inherited: "100000000.00",
  platformDefault: "100000000.00",
  maximum: "1000000000.00",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  deny.mockReset().mockResolvedValue(null);
  fetcher.mockReset();
  revalidate.mockReset();
});

describe("changeBidCeilingAction", () => {
  it("needs SALES_ACCESS for a lot or sale and the platform admin rule for the default", async () => {
    fetcher.mockResolvedValue(json({ data: VIEW }));
    await changeBidCeilingAction({ kind: "lot", id: LOT }, { ceiling: "5", reason: "Because" });
    await changeBidCeilingAction({ kind: "sale", id: LOT }, { ceiling: "5", reason: "Because" });
    await changeBidCeilingAction({ kind: "platform" }, { ceiling: "5", reason: "Because" });
    expect(deny.mock.calls.map(([rule]) => rule)).toEqual([
      SALES_ACCESS,
      SALES_ACCESS,
      PLATFORM_ADMIN_ACCESS,
    ]);
  });

  it("sends nothing when the person lacks the permission", async () => {
    deny.mockResolvedValue({ ok: false, error: "You do not have permission", status: 403 });
    const result = await changeBidCeilingAction(
      { kind: "lot", id: LOT },
      { ceiling: "5", reason: "Because" },
    );
    expect(result).toMatchObject({ ok: false, status: 403 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("puts the ceiling and the trimmed reason to the API and refreshes the page", async () => {
    fetcher.mockResolvedValue(json({ data: VIEW }));
    const result = await changeBidCeilingAction(
      { kind: "lot", id: LOT },
      { ceiling: "200000000.00", reason: "  Rare collection  " },
    );
    expect(fetcher).toHaveBeenCalledWith(`/admin/lots/${LOT}/bid-ceiling`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ceiling: "200000000.00", reason: "Rare collection" }),
    });
    expect(result).toEqual({ ok: true, data: VIEW });
    expect(revalidate).toHaveBeenCalledWith(`/admin/lots/${LOT}`, "layout");
  });

  it("refuses a short reason without calling the API", async () => {
    const result = await changeBidCeilingAction(
      { kind: "platform" },
      { ceiling: "5", reason: " a " },
    );
    expect(result).toMatchObject({
      ok: false,
      status: 400,
      fieldErrors: { reason: ["Enter a reason of at least 3 characters."] },
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuses an id that is not a UUID", async () => {
    const result = await changeBidCeilingAction(
      { kind: "sale", id: "../x" },
      { ceiling: "5", reason: "Because" },
    );
    expect(result).toMatchObject({ ok: false, status: 404 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    [
      "ceiling_below_current",
      { current: "100000000.00" },
      "The ceiling can only go up. It is £100,000,000 now.",
    ],
    [
      "ceiling_above_maximum",
      { maximum: "1000000000.00" },
      "The ceiling can be at most £1,000,000,000.",
    ],
    [
      "ceiling_below_lot_prices",
      { required: "120000000.00", requiredFor: "high_estimate" },
      "The ceiling must be at least the lot's high estimate (£120,000,000).",
    ],
  ])("carries %s, its details and its words back to the sheet", async (code, details, message) => {
    fetcher.mockResolvedValue(json({ error: message, code, details }, 400));
    const result = await changeBidCeilingAction(
      { kind: "lot", id: LOT },
      { ceiling: "5", reason: "Because" },
    );
    expect(result).toEqual({
      ok: false,
      error: message,
      status: 400,
      errorCode: code,
      meta: details,
      fieldErrors: { ceiling: [message] },
    });
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("answers a stale sign-in as the step-up failure", async () => {
    fetcher.mockResolvedValue(
      json({ error: "Recent sign-in required", code: STAFF_STEP_UP_REQUIRED }, 403),
    );
    const result = await changeBidCeilingAction(
      { kind: "platform" },
      { ceiling: "5", reason: "Because" },
    );
    expect(result).toMatchObject({ ok: false, errorCode: STAFF_STEP_UP_REQUIRED });
  });
});
