import type { Sale } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSaleroomPageJsonLd } from "./saleroom-page.seo";

vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => "https://bid.example.test" }));
vi.mock("@/lib/sale-stream-policy", () => ({
  resolveSaleStreamContext: () => ({ phase: "recording" }),
}));
vi.mock("@auction/validators", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@auction/validators")>()),
  parseStreamEmbedUrl: () => ({ src: "https://www.youtube.com/embed/abc" }),
}));

const sale = {
  id: "s1",
  slug: "autumn-sale",
  title: "Autumn Sale",
  status: "ended",
  deliveryMode: "online",
  streamUrl: "https://youtu.be/abc",
  startTime: "2026-12-01T10:00:00.000Z",
  endTime: "2026-12-02T10:00:00.000Z",
  coverImages: ["uploads/cover.jpg"],
} as unknown as Sale;

describe("buildSaleroomPageJsonLd", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
  });

  it("gives the recording video an absolute thumbnail from the cover", () => {
    const html = buildSaleroomPageJsonLd({
      sale,
      basePath: "/sales/autumn-sale",
      lotVMs: [],
      dayGalleryVM: null,
      showPressSection: false,
    });

    expect(html).toContain('"thumbnailUrl":"https://media.example.test/uploads/cover.jpg"');
  });

  it("emits no recording video when the sale has no cover to use as its thumbnail", () => {
    const html = buildSaleroomPageJsonLd({
      sale: { ...sale, coverImages: [] } as unknown as Sale,
      basePath: "/sales/autumn-sale",
      lotVMs: [],
      dayGalleryVM: null,
      showPressSection: false,
    });

    expect(html).not.toContain("VideoObject");
  });
});
