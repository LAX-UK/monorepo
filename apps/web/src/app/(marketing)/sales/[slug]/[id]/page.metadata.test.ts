import { metadataForSale } from "@/lib/seo/metadata-factory";
import { describe, expect, it, vi } from "vitest";
import { generateMetadata } from "./page";

const reads = vi.hoisted(() => ({ shell: vi.fn() }));

vi.mock("@/lib/marketing/load-saleroom-detail-page", () => ({
  loadSaleroomDetailMetadataShell: reads.shell,
  loadSaleroomDetailPage: vi.fn(),
}));
vi.mock("@/components/sections/saleroom/saleroom-detail-view", () => ({
  SaleroomDetailView: () => null,
}));

const SALE_ID = "11111111-1111-4111-8111-111111111111";

const ENDED_SALE = { id: SALE_ID, title: "Evening sale", description: null, status: "ended" };

const metadataFor = (publicStatus: "ended" | "cancelled") => {
  reads.shell.mockResolvedValue({
    sale: ENDED_SALE,
    publicStatus,
  });
  return generateMetadata({
    params: Promise.resolve({ id: SALE_ID, slug: "evening-sale" }),
    searchParams: Promise.resolve({}),
  });
};

describe("sale page metadata", () => {
  it("keeps a sale shown as cancelled out of search engines", async () => {
    const metadata = await metadataFor("cancelled");
    expect(metadata.robots).toMatchObject({ index: false });
    expect(JSON.stringify(metadata.title)).toContain("Evening sale was cancelled");
  });

  it("does not for an ended sale", async () => {
    const metadata = await metadataFor("ended");
    expect(metadata).toEqual(metadataForSale(ENDED_SALE, { hasPress: false, hasDayMedia: false }));
  });
});
