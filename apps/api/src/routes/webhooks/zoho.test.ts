import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import type { IRateLimitStore } from "../../services/interfaces/rate-limit-store.js";
import {
  type ZohoArtworkNoticeModifiedTimeMode,
  ZohoArtworkNoticeService,
} from "../../services/zoho-artwork-notice.service.js";
import { ZohoPrintProductNoticeService } from "../../services/zoho-print-product-notice.service.js";
import { ZohoQcNoticeService } from "../../services/zoho-qc-notice.service.js";
import {
  ZOHO_NOTICE_ROUTES,
  createZohoWebhookRoutes,
  registerZohoNoticeRateLimits,
} from "./zoho.js";

const SECRET = "zoho-notice-secret-0123456789-abcdef"; // gitleaks:allow

function makeApp(
  secret: string | null = SECRET,
  modifiedTimeMode: ZohoArtworkNoticeModifiedTimeMode = "required",
) {
  const webhookEvents = { tryClaimEvent: vi.fn(async () => ({ claimed: true })) };
  const enqueue = vi.fn(async () => undefined);
  const log = { warn: vi.fn() };
  const container = {
    zohoArtworkNoticeService: new ZohoArtworkNoticeService(
      secret ?? undefined,
      webhookEvents as never,
      { enqueue },
      { modifiedTimeMode, log },
    ),
  } as unknown as Container;
  const app = new Hono();
  app.route("/webhooks/zoho", createZohoWebhookRoutes(container));
  return { app, webhookEvents, enqueue, log };
}

function post(app: Hono, headers: Record<string, string>, body: string) {
  return app.request("/webhooks/zoho/artworks", { method: "POST", headers, body });
}

const recently = () => new Date(Date.now() - 60_000).toISOString();

describe("POST /webhooks/zoho/artworks", () => {
  it("accepts a notice carrying the secret header", async () => {
    const { app, enqueue } = makeApp();
    const res = await post(
      app,
      { "x-lax-webhook-secret": SECRET, "content-type": "application/json" },
      JSON.stringify({ productId: "5001234567890", modifiedTime: recently() }),
    );
    expect(res.status).toBe(202);
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it("with modifiedTime required, refuses a notice without one or with one in the future", async () => {
    const { app, webhookEvents } = makeApp();
    const headers = { "x-lax-webhook-secret": SECRET };
    const future = new Date(Date.now() + 24 * 3_600_000).toISOString();
    expect((await post(app, headers, JSON.stringify({ productId: "5001234567890" }))).status).toBe(
      400,
    );
    expect(
      (
        await post(
          app,
          headers,
          JSON.stringify({ productId: "5001234567890", modifiedTime: future }),
        )
      ).status,
    ).toBe(400);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("with missing modifiedTime accepted, stores a notice without one and logs a warning", async () => {
    const { app, webhookEvents, enqueue, log } = makeApp(SECRET, "accept_missing");
    const res = await post(
      app,
      { "x-lax-webhook-secret": SECRET },
      JSON.stringify({ productId: "5001234567890" }),
    );
    expect(res.status).toBe(202);
    expect(webhookEvents.tryClaimEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "zoho_artwork",
        payload: { body: { productId: "5001234567890" }, routing: { productId: "5001234567890" } },
      }),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith(
      { alert: "zoho_artwork_notice_missing_modified_time", productId: "5001234567890" },
      expect.any(String),
    );
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain(SECRET);
  });

  it("with missing modifiedTime accepted, still refuses an invalid or future one", async () => {
    const { app, webhookEvents, log } = makeApp(SECRET, "accept_missing");
    const headers = { "x-lax-webhook-secret": SECRET };
    const future = new Date(Date.now() + 24 * 3_600_000).toISOString();
    for (const modifiedTime of ["yesterday", future]) {
      const res = await post(
        app,
        headers,
        JSON.stringify({ productId: "5001234567890", modifiedTime }),
      );
      expect(res.status).toBe(400);
    }
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("rejects a notice without the header", async () => {
    const { app, webhookEvents } = makeApp();
    const res = await post(app, {}, JSON.stringify({ productId: "5001234567890" }));
    expect(res.status).toBe(401);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("does not accept the secret in the query string", async () => {
    const { app } = makeApp();
    const res = await app.request(`/webhooks/zoho/artworks?secret=${SECRET}`, {
      method: "POST",
      body: JSON.stringify({ productId: "5001234567890" }),
    });
    expect(res.status).toBe(401);
  });

  it("answers 503 with an error body when no secret is configured", async () => {
    const { app } = makeApp(null);
    const res = await post(app, { "x-lax-webhook-secret": SECRET }, "{}");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Zoho notices are not configured" });
  });
});

describe("POST /webhooks/zoho/qc", () => {
  function qcApp(secret: string | null = SECRET) {
    const webhookEvents = { tryClaimEvent: vi.fn(async () => ({ claimed: true })) };
    const enqueue = vi.fn(async () => undefined);
    const container = {
      zohoQcNoticeService: new ZohoQcNoticeService(secret ?? undefined, webhookEvents as never, {
        enqueue,
      }),
    } as unknown as Container;
    const app = new Hono();
    app.route("/webhooks/zoho", createZohoWebhookRoutes(container));
    const send = (headers: Record<string, string>, body: string) =>
      app.request("/webhooks/zoho/qc", { method: "POST", headers, body });
    return { send, webhookEvents, enqueue };
  }
  const body = JSON.stringify({
    module: "Framing_Jobs",
    recordId: "1023341000017963001",
    modifiedTime: "2026-11-14T10:00:00+00:00",
  });

  it("stores and queues a notice that carries the secret, once for the same change", async () => {
    const { send, webhookEvents, enqueue } = qcApp();
    expect((await send({ "x-lax-webhook-secret": SECRET }, body)).status).toBe(202);
    expect((await send({ "x-lax-webhook-secret": SECRET }, body)).status).toBe(202);
    const keys = (
      webhookEvents.tryClaimEvent.mock.calls as unknown as [{ eventKey: string }][]
    ).map(([claim]) => claim.eventKey);
    const [first, second] = keys;
    expect(first).toBe(second);
    expect(webhookEvents.tryClaimEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "zoho_qc",
        payload: expect.objectContaining({
          routing: {
            module: "Framing_Jobs",
            recordId: "1023341000017963001",
            modifiedTime: "2026-11-14T10:00:00.000Z",
          },
        }),
      }),
    );
    expect(enqueue).toHaveBeenCalled();
  });

  it("stores nothing without the secret, with a wrong one, or when no secret is configured", async () => {
    const { send, webhookEvents } = qcApp();
    expect((await send({}, body)).status).toBe(401);
    expect((await send({ "x-lax-webhook-secret": "x".repeat(40) }, body)).status).toBe(401);
    expect((await qcApp(null).send({ "x-lax-webhook-secret": SECRET }, body)).status).toBe(503);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("refuses a modified time far in the future, but takes one within clock skew", async () => {
    const { send, webhookEvents } = qcApp();
    const at = (ms: number) =>
      JSON.stringify({
        module: "Framing_Jobs",
        recordId: "1023341000017963001",
        modifiedTime: new Date(Date.now() + ms).toISOString(),
      });
    expect((await send({ "x-lax-webhook-secret": SECRET }, at(24 * 3_600_000))).status).toBe(400);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
    expect((await send({ "x-lax-webhook-secret": SECRET }, at(60_000))).status).toBe(202);
  });

  it("refuses a body naming an unknown module or no record id", async () => {
    const { send, webhookEvents } = qcApp();
    for (const bad of [
      { module: "Deals", recordId: "1023341000017963001" },
      { module: "Framing_Jobs" },
      { module: "Framing_Jobs", recordId: "abc" },
    ]) {
      expect((await send({ "x-lax-webhook-secret": SECRET }, JSON.stringify(bad))).status).toBe(
        400,
      );
    }
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });
});

describe("POST /webhooks/zoho/print-products", () => {
  const PRINT_SECRET = "zoho-print-notice-secret-0123456789-abcdef"; // gitleaks:allow

  function printApp(secret: string | null = PRINT_SECRET) {
    const webhookEvents = { tryClaimEvent: vi.fn(async () => ({ claimed: true })) };
    const enqueue = vi.fn(async () => undefined);
    const container = {
      zohoPrintProductNoticeService: new ZohoPrintProductNoticeService(
        secret ?? undefined,
        webhookEvents as never,
        { enqueue },
      ),
    } as unknown as Container;
    const app = new Hono();
    app.route("/webhooks/zoho", createZohoWebhookRoutes(container));
    const send = (headers: Record<string, string>, body: string) =>
      app.request("/webhooks/zoho/print-products", { method: "POST", headers, body });
    return { send, webhookEvents, enqueue };
  }
  const body = (modifiedTime: string = recently()) =>
    JSON.stringify({ recordId: "1023341000017963001", modifiedTime });

  it("stores and queues a notice carrying its own secret", async () => {
    const { send, webhookEvents, enqueue } = printApp();
    expect((await send({ "x-lax-webhook-secret": PRINT_SECRET }, body())).status).toBe(202);
    expect(webhookEvents.tryClaimEvent).toHaveBeenCalledWith(
      expect.objectContaining({ source: "zoho_print_product" }),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it("does not take the artworks secret, and answers 503 when its own is not configured", async () => {
    const { send, webhookEvents } = printApp();
    expect((await send({ "x-lax-webhook-secret": SECRET }, body())).status).toBe(401);
    expect((await send({}, body())).status).toBe(401);
    expect(
      (await printApp(null).send({ "x-lax-webhook-secret": PRINT_SECRET }, body())).status,
    ).toBe(503);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("refuses a missing modified time and one in the future, but takes one within clock skew", async () => {
    const { send, webhookEvents } = printApp();
    const headers = { "x-lax-webhook-secret": PRINT_SECRET };
    expect((await send(headers, JSON.stringify({ recordId: "1023341000017963001" }))).status).toBe(
      400,
    );
    const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();
    expect((await send(headers, body(ahead(24 * 3_600_000)))).status).toBe(400);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
    expect((await send(headers, body(ahead(60_000)))).status).toBe(202);
  });
});

describe("Zoho notice routes are rate-limited", () => {
  /** An in-memory store with the same contract as the Redis one. */
  function memoryStore(): IRateLimitStore {
    const counts = new Map<string, number>();
    return {
      increment: async (key, max) => {
        const n = (counts.get(key) ?? 0) + 1;
        counts.set(key, n);
        return n > max
          ? { allowed: false, remaining: 0, retryAfterSec: 60 }
          : { allowed: true, remaining: max - n };
      },
    };
  }

  function limitedApp(maxRequests: number) {
    const webhookEvents = { tryClaimEvent: vi.fn(async () => ({ claimed: true })) };
    const container = {
      zohoArtworkNoticeService: new ZohoArtworkNoticeService(SECRET, webhookEvents as never, null, {
        modifiedTimeMode: "required",
      }),
      zohoPrintProductNoticeService: new ZohoPrintProductNoticeService(
        SECRET,
        webhookEvents as never,
        null,
      ),
      zohoQcNoticeService: new ZohoQcNoticeService(SECRET, webhookEvents as never, null),
    } as unknown as Container;
    const app = new Hono();
    registerZohoNoticeRateLimits(app, memoryStore(), { maxRequests });
    app.route("/webhooks/zoho", createZohoWebhookRoutes(container));
    return { app, webhookEvents };
  }

  it.each(ZOHO_NOTICE_ROUTES)(
    "%s answers 429 once a caller passes the budget, before the notice is read",
    async (route) => {
      const { app, webhookEvents } = limitedApp(2);
      const send = () => app.request(`/webhooks/zoho/${route}`, { method: "POST", body: "{}" });
      expect((await send()).status).toBe(401);
      expect((await send()).status).toBe(401);
      const limited = await send();
      expect(limited.status).toBe(429);
      expect(limited.headers.get("Retry-After")).toBe("60");
      expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
    },
  );

  it("gives each route its own budget", async () => {
    const { app } = limitedApp(2);
    const send = (route: string) =>
      app.request(`/webhooks/zoho/${route}`, { method: "POST", body: "{}" });
    for (const route of ZOHO_NOTICE_ROUTES) {
      expect((await send(route)).status).toBe(401);
      expect((await send(route)).status).toBe(401);
    }
    for (const route of ZOHO_NOTICE_ROUTES) {
      expect((await send(route)).status).toBe(429);
    }
  });
});
