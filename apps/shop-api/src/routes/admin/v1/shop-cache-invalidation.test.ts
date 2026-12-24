import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { ShopCacheInvalidator } from "../../../application/ports/shop-cache-invalidator.js";
import { registerShopCacheInvalidation } from "./shop-cache-invalidation.js";

async function buildApp(invalidator: ShopCacheInvalidator) {
  const app = Fastify();
  await app.register(
    async (scope) => {
      registerShopCacheInvalidation(scope, invalidator);
      scope.post("/artworks/:id/publish", async () => ({ ok: true }));
      scope.post("/artworks/:id/fail", async (_request, reply) => reply.code(409).send({}));
      scope.get("/artworks", async () => ({ items: [] }));
      scope.put("/home-features/:slot", async () => ({ ok: true }));
      scope.post("/artists/:id/archive", async () => ({ ok: true }));
      scope.post("/orders/:id/refund", async () => ({ ok: true }));
    },
    { prefix: "/admin/v1" },
  );
  return app;
}

function spy(): ShopCacheInvalidator & { invalidateCatalogue: ReturnType<typeof vi.fn> } {
  return { invalidateCatalogue: vi.fn(async () => {}) };
}

describe("registerShopCacheInvalidation", () => {
  it("purges after a successful artwork, artist or placement write", async () => {
    const invalidator = spy();
    const app = await buildApp(invalidator);
    await app.inject({ method: "POST", url: "/admin/v1/artworks/a1/publish" });
    await app.inject({ method: "POST", url: "/admin/v1/artists/b1/archive" });
    await app.inject({ method: "PUT", url: "/admin/v1/home-features/artists" });
    expect(invalidator.invalidateCatalogue).toHaveBeenCalledTimes(3);
  });

  it("stays quiet for reads, failed writes and writes outside the catalogue", async () => {
    const invalidator = spy();
    const app = await buildApp(invalidator);
    await app.inject({ method: "GET", url: "/admin/v1/artworks" });
    await app.inject({ method: "POST", url: "/admin/v1/artworks/a1/fail" });
    await app.inject({ method: "POST", url: "/admin/v1/orders/o1/refund" });
    expect(invalidator.invalidateCatalogue).not.toHaveBeenCalled();
  });

  it("never fails the write when the purge cannot be delivered", async () => {
    const invalidator = {
      invalidateCatalogue: vi.fn(async () => {
        throw new Error("lax shop revalidation responded 503");
      }),
    };
    const app = await buildApp(invalidator);
    const response = await app.inject({ method: "POST", url: "/admin/v1/artworks/a1/publish" });
    expect(response.statusCode).toBe(200);
    expect(invalidator.invalidateCatalogue).toHaveBeenCalledTimes(1);
  });
});
