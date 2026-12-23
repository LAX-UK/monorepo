import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { IAtgAdminService } from "../../services/interfaces/atg-admin-service.js";
import type { AdminHono } from "./_shared.js";
import { attachAdminAtgRoutes } from "./atg.routes.js";

const SALE_ID = "11111111-1111-4111-8111-111111111111";
const LOT_ID = "22222222-2222-4222-8222-222222222222";

/** The platform shell authenticates upstream; here a stub supplies the staff identity. */
function buildApp(staffRoles: StaffRoles | undefined, atgAdmin: Partial<IAtgAdminService>) {
  const platform: AdminHono = new Hono();
  platform.use("*", async (c, next) => {
    c.set("userId", "staff-1");
    c.set("userRole", "staff");
    c.set("userStaffRoles", staffRoles);
    await next();
  });
  attachAdminAtgRoutes(platform, atgAdmin as IAtgAdminService);
  const app = new Hono();
  app.route("/admin", platform);
  return app;
}

describe("admin ATG routes", () => {
  it("lets sales managers enqueue a push and returns 202", async () => {
    const enqueueSaleAction = vi.fn().mockResolvedValue({ ok: true, jobId: "job-1" });
    const app = buildApp(["sales_manager"], { enqueueSaleAction });

    const res = await app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}/push`, {
      method: "POST",
    });

    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ data: { jobId: "job-1", action: "push" } });
    expect(enqueueSaleAction).toHaveBeenCalledWith(SALE_ID, "push", "staff-1");
  });

  it("lets sales managers ask for a fresh check and maps a throttled one to 429", async () => {
    const enqueueSaleAction = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, jobId: "job-2" })
      .mockResolvedValueOnce({
        ok: false,
        error: { status: 429, code: "poll_throttled", message: "wait" },
      });
    const app = buildApp(["sales_manager"], { enqueueSaleAction });
    const url = `http://test/admin/integrations/atg/sales/${SALE_ID}/poll`;

    const first = await app.request(url, { method: "POST" });
    const second = await app.request(url, { method: "POST" });

    expect(first.status).toBe(202);
    expect(await first.json()).toEqual({ data: { jobId: "job-2", action: "poll" } });
    expect(enqueueSaleAction).toHaveBeenCalledWith(SALE_ID, "poll", "staff-1");
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: "wait", code: "poll_throttled" });
  });

  it("serves the attention counts to sales managers and refuses everyone else", async () => {
    const attention = { ready_to_close: { count: 1, saleIds: [SALE_ID] } };
    const getAttention = vi.fn().mockResolvedValue(attention);

    const allowed = await buildApp(["sales_manager"], { getAttention }).request(
      "http://test/admin/integrations/atg/attention",
    );
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({ data: attention });

    const refused = await buildApp(["finance"], { getAttention }).request(
      "http://test/admin/integrations/atg/attention",
    );
    expect(refused.status).toBe(403);
    expect(getAttention).toHaveBeenCalledTimes(1);
  });

  it("forbids staff without auction.manage", async () => {
    const enqueueSaleAction = vi.fn();
    const status = vi.fn();
    const app = buildApp(["finance"], { enqueueSaleAction, status });

    const post = await app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}/push`, {
      method: "POST",
    });
    const poll = await app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}/poll`, {
      method: "POST",
    });
    const get = await app.request("http://test/admin/integrations/atg/status");

    expect(post.status).toBe(403);
    expect(poll.status).toBe(403);
    expect(get.status).toBe(403);
    expect(enqueueSaleAction).not.toHaveBeenCalled();
    expect(status).not.toHaveBeenCalled();
  });

  it("reports job state to sales managers and 503 when ATG is off", async () => {
    const getJobState = vi.fn().mockResolvedValue("active");
    const app = buildApp(["sales_manager"], { getJobState });

    const res = await app.request("http://test/admin/integrations/atg/jobs/atg.push-sale__abc");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { jobId: "atg.push-sale__abc", state: "active" } });

    getJobState.mockResolvedValue(null);
    const off = await app.request("http://test/admin/integrations/atg/jobs/atg.push-sale__abc");
    expect(off.status).toBe(503);
    expect(await off.json()).toMatchObject({ code: "atg_disabled" });
  });

  it("forbids job status for staff without auction.manage", async () => {
    const getJobState = vi.fn();
    const app = buildApp(["finance"], { getJobState });

    const res = await app.request("http://test/admin/integrations/atg/jobs/atg.push-sale__abc");
    expect(res.status).toBe(403);
    expect(getJobState).not.toHaveBeenCalled();
  });

  it("maps service errors to HTTP status codes", async () => {
    const enqueueSaleAction = vi.fn().mockResolvedValue({
      ok: false,
      error: { status: 503, code: "atg_disabled", message: "off" },
    });
    const app = buildApp(["administrator"], { enqueueSaleAction });

    const res = await app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}/publish`, {
      method: "POST",
    });

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "off", code: "atg_disabled" });
  });

  it("rejects unknown actions and malformed ids before reaching the service", async () => {
    const enqueueSaleAction = vi.fn();
    const app = buildApp(["administrator"], { enqueueSaleAction });

    const badAction = await app.request(
      `http://test/admin/integrations/atg/sales/${SALE_ID}/unpublish`,
      { method: "POST" },
    );
    const badId = await app.request("http://test/admin/integrations/atg/sales/not-a-uuid/push", {
      method: "POST",
    });

    expect(badAction.status).toBe(400);
    expect(badId.status).toBe(400);
    expect(enqueueSaleAction).not.toHaveBeenCalled();
  });

  it("returns the sale sync view and 404 for missing sales", async () => {
    const getSale = vi
      .fn()
      .mockResolvedValueOnce({ saleId: SALE_ID, linked: true, lots: [] })
      .mockResolvedValueOnce(null);
    const app = buildApp(["sales_manager"], { getSale });

    const found = await app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}`);
    const missing = await app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}`);

    expect(found.status).toBe(200);
    expect(await found.json()).toEqual({ data: { saleId: SALE_ID, linked: true, lots: [] } });
    expect(missing.status).toBe(404);
  });

  describe("GET /selling", () => {
    const summary = {
      sellingPlatform: "atg",
      linked: true,
      remoteStatus: "published",
      approvedAt: null,
      soldLotCount: 0,
    };

    it("returns sale and lot summaries for a batch of ids, de-duplicated", async () => {
      const getSaleSellingSummaries = vi.fn().mockResolvedValue({ [SALE_ID]: summary });
      const getLotSellingSummaries = vi
        .fn()
        .mockResolvedValue({ [LOT_ID]: { saleId: SALE_ID, sale: summary, lot: null } });
      const app = buildApp(["sales_manager"], { getSaleSellingSummaries, getLotSellingSummaries });

      const sales = await app.request(
        `http://test/admin/integrations/atg/selling/sales?ids=${SALE_ID},${SALE_ID}`,
      );
      const lots = await app.request(
        `http://test/admin/integrations/atg/selling/lots?ids=${LOT_ID}`,
      );

      expect(sales.status).toBe(200);
      expect(await sales.json()).toEqual({ data: { [SALE_ID]: summary } });
      expect(getSaleSellingSummaries).toHaveBeenCalledWith([SALE_ID]);
      expect(lots.status).toBe(200);
      expect(await lots.json()).toEqual({
        data: { [LOT_ID]: { saleId: SALE_ID, sale: summary, lot: null } },
      });
      expect(getLotSellingSummaries).toHaveBeenCalledWith([LOT_ID]);
    });

    it("rejects missing, malformed and oversized id lists", async () => {
      const getSaleSellingSummaries = vi.fn();
      const app = buildApp(["sales_manager"], { getSaleSellingSummaries });
      const many = Array.from(
        { length: 201 },
        (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
      ).join(",");

      for (const qs of ["", "?ids=", "?ids=not-a-uuid", `?ids=${many}`]) {
        const res = await app.request(`http://test/admin/integrations/atg/selling/sales${qs}`);
        expect(res.status).toBe(400);
      }
      expect(getSaleSellingSummaries).not.toHaveBeenCalled();
    });

    it("forbids staff without auction.manage", async () => {
      const getSaleSellingSummaries = vi.fn();
      const getLotSellingSummaries = vi.fn();
      const app = buildApp(["finance"], { getSaleSellingSummaries, getLotSellingSummaries });

      const sales = await app.request(
        `http://test/admin/integrations/atg/selling/sales?ids=${SALE_ID}`,
      );
      const lots = await app.request(
        `http://test/admin/integrations/atg/selling/lots?ids=${LOT_ID}`,
      );
      expect(sales.status).toBe(403);
      expect(lots.status).toBe(403);
      expect(getSaleSellingSummaries).not.toHaveBeenCalled();
      expect(getLotSellingSummaries).not.toHaveBeenCalled();
    });
  });

  describe("PUT /sales/:id/settings", () => {
    const put = (app: Hono, body: unknown) =>
      app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}/settings`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    it("saves settings as the signed-in staff member", async () => {
      const updateSaleSettings = vi.fn().mockResolvedValue({
        ok: true,
        settings: { auctionType: "Live", distribution: "private_test" },
        pushJobId: null,
      });
      const app = buildApp(["sales_manager"], { updateSaleSettings });

      const res = await put(app, { auctionType: "Live", distribution: "private_test" });

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        data: { settings: { auctionType: "Live", distribution: "private_test" }, pushJobId: null },
      });
      expect(updateSaleSettings).toHaveBeenCalledWith(
        SALE_ID,
        { auctionType: "Live", distribution: "private_test", confirmPublic: false },
        "staff-1",
      );
    });

    it("rejects auction types ATG doesn't allow and unknown fields", async () => {
      const updateSaleSettings = vi.fn();
      const app = buildApp(["administrator"], { updateSaleSettings });

      for (const body of [
        { auctionType: "CatalogueTimed", distribution: "private_test" },
        { auctionType: "Timed", distribution: "white_label_only" },
        { auctionType: "Timed", distribution: "private_test", Private: false },
      ]) {
        expect((await put(app, body)).status).toBe(400);
      }
      expect(updateSaleSettings).not.toHaveBeenCalled();
    });

    it("maps an unavailable auction type to 422 with the refusal message", async () => {
      const updateSaleSettings = vi.fn().mockResolvedValue({
        ok: false,
        error: { status: 422, code: "atg_auction_type_unavailable", message: "Not available" },
      });
      const res = await put(buildApp(["sales_manager"], { updateSaleSettings }), {
        auctionType: "Live",
        distribution: "private_test",
      });
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({
        error: "Not available",
        code: "atg_auction_type_unavailable",
      });
    });

    it("maps locked settings to 409 and forbids staff without auction.manage", async () => {
      const updateSaleSettings = vi.fn().mockResolvedValue({
        ok: false,
        error: { status: 409, code: "atg_settings_locked", message: "locked" },
      });
      const locked = await put(buildApp(["sales_manager"], { updateSaleSettings }), {
        auctionType: "Live",
        distribution: "private_test",
      });
      expect(locked.status).toBe(409);
      expect(await locked.json()).toEqual({ error: "locked", code: "atg_settings_locked" });

      const forbiddenUpdate = vi.fn();
      const forbidden = await put(buildApp(["finance"], { updateSaleSettings: forbiddenUpdate }), {
        auctionType: "Live",
        distribution: "private_test",
      });
      expect(forbidden.status).toBe(403);
      expect(forbiddenUpdate).not.toHaveBeenCalled();
    });
  });

  it("enqueues ATG lot deletion", async () => {
    const enqueueLotDelete = vi.fn().mockResolvedValue({ ok: true, jobId: "job-2" });
    const app = buildApp(["sales_manager"], { enqueueLotDelete });

    const res = await app.request(`http://test/admin/integrations/atg/lots/${LOT_ID}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(202);
    expect(enqueueLotDelete).toHaveBeenCalledWith(LOT_ID);
  });

  describe("PUT saleroom-link", () => {
    const put = (app: ReturnType<typeof buildApp>, body: unknown) =>
      app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}/saleroom-link`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const link = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";

    it("saves a the-saleroom address, or clears it with a blank", async () => {
      const updateSaleroomLink = vi
        .fn()
        .mockImplementation(async (_id: string, url: string | null) => ({
          ok: true,
          saleroomUrl: url,
        }));
      const app = buildApp(["sales_manager"], { updateSaleroomLink });

      const saved = await put(app, { url: link });
      expect(saved.status).toBe(200);
      expect(await saved.json()).toEqual({ data: { saleroomUrl: link } });
      expect(updateSaleroomLink).toHaveBeenCalledWith(SALE_ID, link, "staff-1");

      const cleared = await put(app, { url: "  " });
      expect(await cleared.json()).toEqual({ data: { saleroomUrl: null } });
      expect(updateSaleroomLink).toHaveBeenLastCalledWith(SALE_ID, null, "staff-1");
    });

    it.each([
      "https://example.com/x",
      "http://www.the-saleroom.com/x",
      "https://www.the-saleroom.com.evil.example/x",
    ])("refuses %s with 400 and saves nothing", async (url) => {
      const updateSaleroomLink = vi.fn();
      const res = await put(buildApp(["sales_manager"], { updateSaleroomLink }), { url });
      expect(res.status).toBe(400);
      expect(updateSaleroomLink).not.toHaveBeenCalled();
    });

    it("forbids staff without auction.manage", async () => {
      const updateSaleroomLink = vi.fn();
      const res = await put(buildApp(["finance"], { updateSaleroomLink }), { url: link });
      expect(res.status).toBe(403);
      expect(updateSaleroomLink).not.toHaveBeenCalled();
    });
  });
});

describe("PUT /sales/:id/link", () => {
  const put = (app: Hono, body: unknown) =>
    app.request(`http://test/admin/integrations/atg/sales/${SALE_ID}/link`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  it("saves the address as the signed-in staff member", async () => {
    const link = "https://auctions.lax.bid/auctions/9846/laxc10004";
    const updateSaleLink = vi.fn().mockResolvedValue({ ok: true, whiteLabelUrl: link });
    const res = await put(buildApp(["sales_manager"], { updateSaleLink }), { whiteLabelUrl: link });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { whiteLabelUrl: link } });
    expect(updateSaleLink).toHaveBeenCalledWith(SALE_ID, link, "staff-1");
  });

  it("maps a refused address to 422 with the message, and rejects unknown fields", async () => {
    const updateSaleLink = vi.fn().mockResolvedValue({
      ok: false,
      error: { status: 422, code: "invalid_white_label_url", message: "That isn't a web address." },
    });
    const app = buildApp(["sales_manager"], { updateSaleLink });
    const refused = await put(app, { whiteLabelUrl: "nope" });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toEqual({
      error: "That isn't a web address.",
      code: "invalid_white_label_url",
    });
    expect((await put(app, { whiteLabelUrl: "x", other: 1 })).status).toBe(400);
  });

  it("is for staff who manage auctions", async () => {
    const updateSaleLink = vi.fn();
    const res = await put(buildApp(["finance"], { updateSaleLink }), { whiteLabelUrl: null });
    expect(res.status).toBe(403);
    expect(updateSaleLink).not.toHaveBeenCalled();
  });
});
