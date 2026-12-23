import {
  pageCoverCreditLotParamsSchema,
  pageCoverParamsSchema,
  setPageCoverBodySchema,
} from "@auction/validators";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import {
  requirePageCoversRead,
  requirePageCoversWrite,
} from "../../middleware/require-capability.js";
import type { PageCoverService } from "../../services/page-cover/page-cover.service.js";
import type { AdminHono } from "./_shared.js";

type PageCovers = Pick<PageCoverService, "list" | "set" | "clear" | "creditLot">;

/**
 * The cover pictures staff choose for the Sell, About and Private sales pages. Reading is open to
 * everyone who may see the screen, including naming the lot a cover credits; changing a picture needs
 * the catalogue-editor right.
 */
export function attachAdminPageCoverRoutes(platform: AdminHono, covers: PageCovers): void {
  platform.get("/page-covers", requirePageCoversRead, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ data: await covers.list() });
  });

  platform.get(
    "/page-covers/credit-lots/:lotId",
    requirePageCoversRead,
    zValidator("param", pageCoverCreditLotParamsSchema),
    async (c) => {
      const result = await covers.creditLot(c.req.valid("param").lotId);
      c.header("Cache-Control", "no-store");
      return result.match(
        (lot) => c.json({ data: lot }),
        (error) => c.json({ error: error.message, code: error.code }, asHttpStatus(error.status)),
      );
    },
  );

  platform.put(
    "/page-covers/:page",
    requirePageCoversWrite,
    zValidator("param", pageCoverParamsSchema),
    zValidator("json", setPageCoverBodySchema),
    async (c) => {
      const result = await covers.set(
        c.req.valid("param").page,
        c.req.valid("json"),
        c.get("userId") as string,
      );
      return result.match(
        (stored) => c.json({ data: stored }),
        (error) => c.json({ error: error.message, code: error.code }, asHttpStatus(error.status)),
      );
    },
  );

  platform.delete(
    "/page-covers/:page",
    requirePageCoversWrite,
    zValidator("param", pageCoverParamsSchema),
    async (c) => {
      await covers.clear(c.req.valid("param").page, c.get("userId") as string);
      return c.body(null, 204);
    },
  );
}
