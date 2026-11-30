import { Hono } from "hono";
import type { ContainerZohoWebhookRoutesSlice } from "../../container.js";
import { asHttpStatus } from "../../lib/http-status.js";
import { createRateLimitMiddleware } from "../../middleware/rate-limit.js";
import type { IRateLimitStore } from "../../services/interfaces/rate-limit-store.js";

/** Header the Zoho workflow webhook sends its shared secret in. */
export const ZOHO_WEBHOOK_SECRET_HEADER = "x-lax-webhook-secret";

/** The Zoho notice routes, under `/webhooks/zoho`. */
export const ZOHO_NOTICE_ROUTES = ["artworks", "print-products", "qc"] as const;

/**
 * Rate-limits each Zoho notice route, per client address and route. The budget is higher than
 * the general one: a mass update in Zoho sends one notice per record from a few Zoho addresses,
 * and Zoho does not retry a 429. Registered before the routes, so a 429 reads nothing.
 */
export function registerZohoNoticeRateLimits(
  app: Hono,
  store: IRateLimitStore,
  options: { maxRequests: number },
): void {
  for (const route of ZOHO_NOTICE_ROUTES) {
    app.use(
      `/webhooks/zoho/${route}`,
      createRateLimitMiddleware(store, { maxRequests: options.maxRequests }),
    );
  }
}

/**
 * Notices from Zoho workflow rules: `POST /webhooks/zoho/artworks` (Products),
 * `POST /webhooks/zoho/print-products` (print runs) and `POST /webhooks/zoho/qc`. Each has its own
 * shared secret and is rate-limited by `registerZohoNoticeRateLimits`.
 */
export function createZohoWebhookRoutes(container: ContainerZohoWebhookRoutesSlice) {
  const r = new Hono();

  r.post("/artworks", async (c) => {
    const raw = await c.req.text();
    const response = await container.zohoArtworkNoticeService.handle(
      c.req.header(ZOHO_WEBHOOK_SECRET_HEADER),
      raw,
    );
    if (response.body === null) return c.body(null, asHttpStatus(response.status));
    return c.json(response.body, asHttpStatus(response.status));
  });

  r.post("/print-products", async (c) => {
    const raw = await c.req.text();
    const response = await container.zohoPrintProductNoticeService.handle(
      c.req.header(ZOHO_WEBHOOK_SECRET_HEADER),
      raw,
    );
    if (response.body === null) return c.body(null, asHttpStatus(response.status));
    return c.json(response.body, asHttpStatus(response.status));
  });

  r.post("/qc", async (c) => {
    const raw = await c.req.text();
    const response = await container.zohoQcNoticeService.handle(
      c.req.header(ZOHO_WEBHOOK_SECRET_HEADER),
      raw,
    );
    if (response.body === null) return c.body(null, asHttpStatus(response.status));
    return c.json(response.body, asHttpStatus(response.status));
  });

  return r;
}
