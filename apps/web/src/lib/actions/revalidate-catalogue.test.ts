import { CATALOGUE_ARTISTS_TAG, CATALOGUE_MEGA_MENU_TAG } from "@/lib/data/cache-tags";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const revalidateTag = vi.fn();
vi.mock("next/cache", () => ({ revalidateTag: (tag: string) => revalidateTag(tag) }));

import { revalidateArtistCatalogueCache } from "./revalidate-catalogue";

describe("revalidateArtistCatalogueCache", () => {
  it("clears the artist directory and the Artists menu", () => {
    revalidateArtistCatalogueCache();
    expect(revalidateTag.mock.calls.map(([tag]) => tag).sort()).toEqual(
      [CATALOGUE_ARTISTS_TAG, CATALOGUE_MEGA_MENU_TAG].sort(),
    );
  });
});
