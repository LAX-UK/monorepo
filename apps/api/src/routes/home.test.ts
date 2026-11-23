import { describe, expect, it } from "vitest";
import { createHomeRoutes } from "./home.js";

describe("public home routes", () => {
  it("returns the selling band's still picture key", async () => {
    const app = createHomeRoutes({
      cover: { homeSellingImage: async () => ({ imageKey: "uploads/pending/sales/home.jpg" }) },
    });
    const res = await app.request("/selling-image");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { imageKey: "uploads/pending/sales/home.jpg" } });
  });

  it("returns null when staff have not set one", async () => {
    const app = createHomeRoutes({ cover: { homeSellingImage: async () => ({ imageKey: null }) } });
    expect(await (await app.request("/selling-image")).json()).toEqual({
      data: { imageKey: null },
    });
  });
});
