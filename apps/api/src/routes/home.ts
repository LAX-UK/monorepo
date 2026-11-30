import { Hono } from "hono";
import type { SaleCoverService } from "../services/sale-cover/sale-cover.service.js";

/** What the public home routes read: only staff's home choices that belong to no sale. */
export type HomeRoutesDeps = { cover: Pick<SaleCoverService, "homeSellingImage"> };

/**
 * Public reads for the LAX Bid home page. `/selling-image` is the storage key of the still
 * picture staff set beside "Thinking of selling?", or null; the home shows it only when no sold
 * work or coming-up highlight can fill the band. Cached like the rest of the public catalogue.
 */
export function createHomeRoutes(deps: HomeRoutesDeps) {
  const r = new Hono();

  r.get("/selling-image", async (c) => c.json({ data: await deps.cover.homeSellingImage() }));

  return r;
}
