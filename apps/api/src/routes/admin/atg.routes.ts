import { ATG_AUCTION_TYPES, ATG_DISTRIBUTIONS } from "@auction/types";
import {
  lotIdParamSchema,
  saleIdParamSchema,
  theSaleroomLinkInputSchema,
} from "@auction/validators";
import { z } from "zod";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import { requireAuctionManage } from "../../middleware/require-capability.js";
import type { IAtgAdminService } from "../../services/interfaces/atg-admin-service.js";
import type { AdminHono } from "./_shared.js";

const saleActionParamSchema = saleIdParamSchema.extend({
  action: z.enum(["push", "publish", "close", "poll"]),
});

const jobIdParamSchema = z.object({ jobId: z.string().min(1) });

/** Comma-separated ids, one page of a list at most. */
const MAX_SELLING_IDS = 200;
const sellingIdsQuerySchema = z.object({
  ids: z
    .string()
    .transform((raw) => [
      ...new Set(
        raw
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(z.string().uuid()).min(1).max(MAX_SELLING_IDS)),
});

const saleSettingsBodySchema = z
  .object({
    auctionType: z.enum(ATG_AUCTION_TYPES),
    distribution: z.enum(ATG_DISTRIBUTIONS),
    confirmPublic: z.boolean().default(false),
  })
  .strict();

const saleLinkBodySchema = z.object({ whiteLabelUrl: z.string().max(2048).nullable() }).strict();
const saleroomLinkBodySchema = z.object({ url: theSaleroomLinkInputSchema }).strict();

/**
 * Staff-only ATG White Label controls under `/admin/integrations/atg`, gated on
 * `auction.manage`. ATG traffic only happens through enqueued `atg-sync` jobs; the worker
 * talks to ATG.
 */
export function attachAdminAtgRoutes(platform: AdminHono, atg: IAtgAdminService): void {
  // Guards must be path-scoped and registered before the routes they protect: Hono merges
  // handlers into one router, so a later `use("*")` would gate unrelated platform routes.
  platform.use("/integrations/atg", requireAuctionManage);
  platform.use("/integrations/atg/*", requireAuctionManage);

  platform.get("/integrations/atg/status", (c) => c.json({ data: atg.status() }));

  platform.get(
    "/integrations/atg/jobs/:jobId",
    zValidator("param", jobIdParamSchema),
    async (c) => {
      const { jobId } = c.req.valid("param");
      const state = await atg.getJobState(jobId);
      if (state == null) {
        return c.json({ error: "ATG sync is not enabled", code: "atg_disabled" }, 503);
      }
      return c.json({ data: { jobId, state } });
    },
  );

  // Sales waiting on staff (ready to close, changed on ATG, not confirmed, no lots), for the Sales list.
  platform.get("/integrations/atg/attention", async (c) =>
    c.json({ data: await atg.getAttention() }),
  );

  // Where each sale or lot sells, for headers and list markers. Served while ATG sync is off.
  platform.get(
    "/integrations/atg/selling/sales",
    zValidator("query", sellingIdsQuerySchema),
    async (c) => c.json({ data: await atg.getSaleSellingSummaries(c.req.valid("query").ids) }),
  );

  platform.get(
    "/integrations/atg/selling/lots",
    zValidator("query", sellingIdsQuerySchema),
    async (c) => c.json({ data: await atg.getLotSellingSummaries(c.req.valid("query").ids) }),
  );

  platform.get("/integrations/atg/sales/:id", zValidator("param", saleIdParamSchema), async (c) => {
    const { id } = c.req.valid("param");
    const view = await atg.getSale(id);
    if (!view) return c.json({ error: "Sale not found", code: "sale_not_found" }, 404);
    return c.json({ data: view });
  });

  platform.put(
    "/integrations/atg/sales/:id/settings",
    zValidator("param", saleIdParamSchema),
    zValidator("json", saleSettingsBodySchema),
    async (c) => {
      const userId = c.get("userId");
      if (!userId) return c.json({ error: "Unauthorized", code: "unauthorized" }, 401);
      const result = await atg.updateSaleSettings(
        c.req.valid("param").id,
        c.req.valid("json"),
        userId,
      );
      if (!result.ok) {
        return c.json(
          { error: result.error.message, code: result.error.code },
          asHttpStatus(result.error.status),
        );
      }
      return c.json({ data: { settings: result.settings, pushJobId: result.pushJobId } });
    },
  );

  platform.put(
    "/integrations/atg/sales/:id/link",
    zValidator("param", saleIdParamSchema),
    zValidator("json", saleLinkBodySchema),
    async (c) => {
      const userId = c.get("userId");
      if (!userId) return c.json({ error: "Unauthorized", code: "unauthorized" }, 401);
      const result = await atg.updateSaleLink(
        c.req.valid("param").id,
        c.req.valid("json").whiteLabelUrl,
        userId,
      );
      if (!result.ok) {
        return c.json(
          { error: result.error.message, code: result.error.code },
          asHttpStatus(result.error.status),
        );
      }
      return c.json({ data: { whiteLabelUrl: result.whiteLabelUrl } });
    },
  );

  platform.put(
    "/integrations/atg/sales/:id/saleroom-link",
    zValidator("param", saleIdParamSchema),
    zValidator("json", saleroomLinkBodySchema),
    async (c) => {
      const userId = c.get("userId");
      if (!userId) return c.json({ error: "Unauthorized", code: "unauthorized" }, 401);
      const result = await atg.updateSaleroomLink(
        c.req.valid("param").id,
        c.req.valid("json").url,
        userId,
      );
      if (!result.ok) {
        return c.json(
          { error: result.error.message, code: result.error.code },
          asHttpStatus(result.error.status),
        );
      }
      return c.json({ data: { saleroomUrl: result.saleroomUrl } });
    },
  );

  platform.post(
    "/integrations/atg/sales/:id/:action",
    zValidator("param", saleActionParamSchema),
    async (c) => {
      const { id, action } = c.req.valid("param");
      const userId = c.get("userId");
      if (!userId) return c.json({ error: "Unauthorized", code: "unauthorized" }, 401);
      const result = await atg.enqueueSaleAction(id, action, userId);
      if (!result.ok) {
        return c.json(
          { error: result.error.message, code: result.error.code },
          asHttpStatus(result.error.status),
        );
      }
      return c.json({ data: { jobId: result.jobId, action } }, 202);
    },
  );

  platform.delete(
    "/integrations/atg/lots/:id",
    zValidator("param", lotIdParamSchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await atg.enqueueLotDelete(id);
      if (!result.ok) {
        return c.json(
          { error: result.error.message, code: result.error.code },
          asHttpStatus(result.error.status),
        );
      }
      return c.json({ data: { jobId: result.jobId } }, 202);
    },
  );
}
