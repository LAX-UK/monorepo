import { bidCeilingDefaultBodySchema, bidCeilingOverrideBodySchema } from "@auction/validators";
import type { Context } from "hono";
import { z } from "zod";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import {
  requireLotsRead,
  requirePlatformAdminFull,
  requireSalesAccess,
  requireSalesRead,
} from "../../middleware/require-capability.js";
import type { AdminBidCeilingRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { BidCeilingSettingsResult } from "../../services/interfaces/bid-ceiling-settings-service.js";
import type { AdminHono } from "./_shared.js";

const lotParams = z.object({ lotId: z.string().uuid() });
const saleParams = z.object({ saleId: z.string().uuid() });

/**
 * The bid ceiling (docs/design/bid-limits.md, "Configuration"). The platform default is for
 * administrators (`platform.admin.full`); a sale's and a lot's are for anyone with `SALES_ACCESS`,
 * which cataloguers do not have. Reading a lot's is open to anyone who can read lots, so the lot
 * form can show it. Every change needs a recent sign-in (the step-up gate lists these paths), a
 * reason of 3 to 500 characters, and writes one audit event. A refusal carries its code and the
 * amounts it names.
 */
export function attachAdminBidCeilingRoutes(
  platform: AdminHono,
  container: AdminBidCeilingRoutesContainer,
): void {
  const service = container.admin.bidCeilings;
  const actorOf = (c: Context) => ({ userId: c.get("userId") as string });

  function answer(c: Context, result: BidCeilingSettingsResult<unknown>) {
    c.header("Cache-Control", "no-store");
    if (result.isOk()) return c.json({ data: result.value });
    const error = result.error;
    if (error.kind === "refused") {
      return c.json(
        { error: error.message, code: error.refusal.code, details: error.refusal.details },
        asHttpStatus(error.status),
      );
    }
    return c.json({ error: error.message, code: "not_found" }, asHttpStatus(error.status));
  }

  platform.get(
    "/lots/:lotId/bid-ceiling",
    requireLotsRead,
    zValidator("param", lotParams),
    async (c) => answer(c, await service.lot(c.req.valid("param").lotId)),
  );

  platform.put(
    "/lots/:lotId/bid-ceiling",
    requireSalesAccess,
    zValidator("param", lotParams),
    zValidator("json", bidCeilingOverrideBodySchema),
    async (c) =>
      answer(
        c,
        await service.changeLot(actorOf(c), c.req.valid("param").lotId, c.req.valid("json")),
      ),
  );

  platform.get(
    "/sales/:saleId/bid-ceiling",
    requireSalesRead,
    zValidator("param", saleParams),
    async (c) => answer(c, await service.sale(c.req.valid("param").saleId)),
  );

  platform.put(
    "/sales/:saleId/bid-ceiling",
    requireSalesAccess,
    zValidator("param", saleParams),
    zValidator("json", bidCeilingOverrideBodySchema),
    async (c) =>
      answer(
        c,
        await service.changeSale(actorOf(c), c.req.valid("param").saleId, c.req.valid("json")),
      ),
  );

  platform.get("/settings/bidding", requirePlatformAdminFull, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ data: await service.platform() });
  });

  platform.put(
    "/settings/bidding/ceiling",
    requirePlatformAdminFull,
    zValidator("json", bidCeilingDefaultBodySchema),
    async (c) => answer(c, await service.changePlatformDefault(actorOf(c), c.req.valid("json"))),
  );
}
