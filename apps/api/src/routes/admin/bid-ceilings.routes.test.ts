import { SALES_ACCESS, type StaffRoles, userHasAccessTo, userStaffRoles } from "@auction/types";
import { Hono } from "hono";
import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { findDangerousStaffAction } from "../../middleware/dangerous-staff-actions.js";
import { attachAdminBidCeilingRoutes } from "./bid-ceilings.routes.js";

const LOT = "d0000000-0000-4000-8000-0000000000a1";
const SALE = "d0000000-0000-4000-8000-0000000000a2";
const VIEW = {
  override: null,
  effective: "100000000.00",
  inherited: "100000000.00",
  platformDefault: "100000000.00",
  maximum: "1000000000.00",
};
const REASON = "Rare collection, estimate raised";

function createApp(staffRoles: StaffRoles | undefined) {
  const bidCeilings = {
    lot: vi.fn().mockResolvedValue(ok(VIEW)),
    sale: vi.fn().mockResolvedValue(ok(VIEW)),
    platform: vi.fn().mockResolvedValue(VIEW),
    changeLot: vi.fn().mockResolvedValue(ok(VIEW)),
    changeSale: vi.fn().mockResolvedValue(ok(VIEW)),
    changePlatformDefault: vi.fn().mockResolvedValue(ok(VIEW)),
  };
  const app = new Hono<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>();
  app.use("*", async (c, next) => {
    c.set("userId", "staff-1");
    c.set("userRole", "staff");
    c.set("userStaffRoles", staffRoles);
    await next();
  });
  attachAdminBidCeilingRoutes(app as never, { admin: { bidCeilings } } as never);
  return { app, bidCeilings };
}

const put = (body: unknown) => ({
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const CHANGE = { ceiling: "200000000", reason: REASON };

describe("bid ceiling settings: who may change what", () => {
  it.each(userStaffRoles)(
    "%s: follows SALES_ACCESS for a lot or sale, administrators for the default",
    async (role) => {
      const sales = userHasAccessTo("staff", [role], SALES_ACCESS);
      const administrator = role === "administrator";

      for (const path of [`/lots/${LOT}/bid-ceiling`, `/sales/${SALE}/bid-ceiling`]) {
        const { app, bidCeilings } = createApp([role]);
        const res = await app.request(`http://test${path}`, put(CHANGE));
        expect(res.status === 403, `${role} PUT ${path}`).toBe(!sales);
        const called =
          bidCeilings.changeLot.mock.calls.length + bidCeilings.changeSale.mock.calls.length;
        expect(called, `${role} PUT ${path} reached the service`).toBe(sales ? 1 : 0);
      }

      const { app, bidCeilings } = createApp([role]);
      const res = await app.request("http://test/settings/bidding/ceiling", put(CHANGE));
      expect(res.status === 403, `${role} PUT default`).toBe(!administrator);
      expect(bidCeilings.changePlatformDefault).toHaveBeenCalledTimes(administrator ? 1 : 0);
    },
  );

  it("keeps cataloguers and saleroom clerks out of every change", async () => {
    for (const role of ["cataloguer", "saleroom_clerk"] as const) {
      if (!userStaffRoles.includes(role as never)) continue;
      const { app } = createApp([role as never]);
      for (const path of [
        `/lots/${LOT}/bid-ceiling`,
        `/sales/${SALE}/bid-ceiling`,
        "/settings/bidding/ceiling",
      ]) {
        expect((await app.request(`http://test${path}`, put(CHANGE))).status).toBe(403);
      }
    }
  });

  it("lets sales managers and administrators change a lot and a sale, and only administrators the default", async () => {
    const manager = createApp(["sales_manager"]);
    expect(
      (await manager.app.request(`http://test/lots/${LOT}/bid-ceiling`, put(CHANGE))).status,
    ).toBe(200);
    expect(
      (await manager.app.request(`http://test/sales/${SALE}/bid-ceiling`, put(CHANGE))).status,
    ).toBe(200);
    expect(
      (await manager.app.request("http://test/settings/bidding/ceiling", put(CHANGE))).status,
    ).toBe(403);
    const admin = createApp(["administrator"]);
    expect(
      (await admin.app.request("http://test/settings/bidding/ceiling", put(CHANGE))).status,
    ).toBe(200);
    expect(admin.bidCeilings.changePlatformDefault).toHaveBeenCalledWith(
      { userId: "staff-1" },
      { ceiling: "200000000", reason: REASON },
    );
  });

  it("limits reading the default to administrators and a lot's ceiling to people who can read lots", async () => {
    const manager = createApp(["sales_manager"]);
    expect((await manager.app.request("http://test/settings/bidding")).status).toBe(403);
    const admin = createApp(["administrator"]);
    expect((await admin.app.request("http://test/settings/bidding")).status).toBe(200);
    const none = createApp(undefined);
    expect((await none.app.request(`http://test/lots/${LOT}/bid-ceiling`)).status).toBe(403);
  });
});

describe("bid ceiling settings: the request", () => {
  it.each([
    ["no reason", { ceiling: "200000000" }],
    ["a reason of two characters", { ceiling: "200000000", reason: "ok" }],
    ["a reason of 501 characters", { ceiling: "200000000", reason: "x".repeat(501) }],
    ["a blank reason", { ceiling: "200000000", reason: "   " }],
    ["a negative ceiling", { ceiling: "-5", reason: REASON }],
    ["a ceiling of zero", { ceiling: "0", reason: REASON }],
    ["more than two decimals", { ceiling: "5.001", reason: REASON }],
    ["text for a ceiling", { ceiling: "lots", reason: REASON }],
    ["an unknown field", { ceiling: "5", reason: REASON, extra: 1 }],
  ])("refuses %s before it reaches the service", async (_name, body) => {
    const { app, bidCeilings } = createApp(["administrator"]);
    for (const path of [
      `/lots/${LOT}/bid-ceiling`,
      `/sales/${SALE}/bid-ceiling`,
      "/settings/bidding/ceiling",
    ]) {
      expect((await app.request(`http://test${path}`, put(body))).status, path).toBe(400);
    }
    expect(bidCeilings.changeLot).not.toHaveBeenCalled();
    expect(bidCeilings.changeSale).not.toHaveBeenCalled();
    expect(bidCeilings.changePlatformDefault).not.toHaveBeenCalled();
  });

  it("accepts a reason of exactly 3 and 500 characters", async () => {
    const { app } = createApp(["administrator"]);
    for (const reason of ["abc", "x".repeat(500)]) {
      expect(
        (await app.request(`http://test/lots/${LOT}/bid-ceiling`, put({ ceiling: "5", reason })))
          .status,
      ).toBe(200);
    }
  });

  it("clears a lot or sale override with null, but the default must have a value", async () => {
    const { app, bidCeilings } = createApp(["administrator"]);
    const clear = { ceiling: null, reason: REASON };
    expect((await app.request(`http://test/lots/${LOT}/bid-ceiling`, put(clear))).status).toBe(200);
    expect(bidCeilings.changeLot).toHaveBeenCalledWith({ userId: "staff-1" }, LOT, clear);
    expect((await app.request("http://test/settings/bidding/ceiling", put(clear))).status).toBe(
      400,
    );
  });

  it("refuses ids that are not UUIDs", async () => {
    const { app } = createApp(["administrator"]);
    expect((await app.request("http://test/lots/nope/bid-ceiling", put(CHANGE))).status).toBe(400);
  });
});

describe("bid ceiling settings: what a refusal says", () => {
  it.each([
    ["ceiling_below_current", { current: "100000000.00" }],
    ["ceiling_above_maximum", { maximum: "1000000000.00" }],
    ["ceiling_below_lot_prices", { required: "120000000.00", requiredFor: "high_estimate" }],
  ] as const)("answers %s with 400, the code and its details", async (code, details) => {
    const { app, bidCeilings } = createApp(["administrator"]);
    bidCeilings.changeLot.mockResolvedValue(
      err({
        kind: "refused",
        status: 400,
        message: "Refused in words.",
        refusal: { code, details },
      }),
    );
    const res = await app.request(`http://test/lots/${LOT}/bid-ceiling`, put(CHANGE));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Refused in words.", code, details });
  });

  it("answers 404 for a lot that is not there", async () => {
    const { app, bidCeilings } = createApp(["administrator"]);
    bidCeilings.changeLot.mockResolvedValue(
      err({ kind: "not_found", status: 404, message: "We couldn't find that lot." }),
    );
    const res = await app.request(`http://test/lots/${LOT}/bid-ceiling`, put(CHANGE));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "We couldn't find that lot.", code: "not_found" });
  });

  it("never lets a ceiling answer be cached", async () => {
    const { app } = createApp(["administrator"]);
    const res = await app.request(`http://test/sales/${SALE}/bid-ceiling`);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("bid ceiling settings: step-up", () => {
  it("lists every change as an amount change that needs a recent sign-in, and no read", () => {
    for (const path of [
      `/admin/lots/${LOT}/bid-ceiling`,
      `/admin/sales/${SALE}/bid-ceiling`,
      "/admin/settings/bidding/ceiling",
    ]) {
      expect(findDangerousStaffAction("PUT", path)?.category, path).toBe("amount_change");
      expect(findDangerousStaffAction("GET", path), path).toBeNull();
    }
    expect(findDangerousStaffAction("GET", "/admin/settings/bidding")).toBeNull();
  });
});
