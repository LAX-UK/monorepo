import type { FastifyInstance } from "fastify";
import type { ShopCacheInvalidator } from "../../../application/ports/shop-cache-invalidator.js";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The admin routes whose writes change what lax shop's menus show: artworks (editions and the
 * categories they sit in), artists and the home placements that feature them.
 */
const CATALOGUE_ROUTE_PREFIXES = [
  "/admin/v1/artworks",
  "/admin/v1/artists",
  "/admin/v1/home-features",
] as const;

function isCatalogueRoute(url: string): boolean {
  return CATALOGUE_ROUTE_PREFIXES.some((prefix) => url === prefix || url.startsWith(`${prefix}/`));
}

/**
 * Notifies lax shop after every successful catalogue write so its header menus drop their
 * cached categories and artists. Running in `onResponse` guarantees the handler, and so the
 * database transaction, has already committed: a rolled-back write ends in an error status and
 * never notifies. Delivery failures are logged and dropped, because the response is already sent
 * and lax shop's five-minute expiry still converges.
 */
export function registerShopCacheInvalidation(
  app: FastifyInstance,
  invalidator: ShopCacheInvalidator,
) {
  app.addHook("onResponse", async (request, reply) => {
    if (READ_METHODS.has(request.method)) return;
    if (reply.statusCode < 200 || reply.statusCode >= 300) return;
    if (!isCatalogueRoute(request.routeOptions.url ?? "")) return;
    try {
      await invalidator.invalidateCatalogue();
    } catch (error) {
      request.log.warn({ err: error }, "lax shop catalogue cache invalidation failed");
    }
  });
}
