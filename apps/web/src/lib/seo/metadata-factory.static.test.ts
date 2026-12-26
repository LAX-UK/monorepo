import { describe, expect, it } from "vitest";
import { metadataForListing, metadataForStatic } from "./metadata-factory";

function imageUrls(images: unknown): string[] {
  const list = Array.isArray(images) ? images : images ? [images] : [];
  return list.map((image) =>
    typeof image === "string" ? image : String((image as { url: string }).url),
  );
}

describe("metadataForStatic", () => {
  const meta = metadataForStatic({ title: "About", description: "About us.", path: "/about" });

  it("gives the page the default lax bid share image", () => {
    const [image] = (meta.openGraph?.images ?? []) as {
      url: string;
      width: number;
      height: number;
    }[];
    expect(image?.url).toMatch(/\/opengraph-image$/);
    expect([image?.width, image?.height]).toEqual([1200, 630]);
  });

  it("uses the same image for the share card on social sites", () => {
    expect(imageUrls(meta.twitter?.images)).toEqual(imageUrls(meta.openGraph?.images));
  });

  it("keeps the listing pages (results, calendar) on the same default", () => {
    const listing = metadataForListing({
      title: "Auctions",
      description: "Sales.",
      path: "/sales",
    });
    expect(imageUrls(listing.openGraph?.images)).toHaveLength(1);
  });
});
