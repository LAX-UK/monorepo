import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const fetchHomeLots = vi.fn();
const getServerCategoryInterests = vi.fn();
const getPublicCategories = vi.fn();
const getLotMediaTreatments = vi.fn();
const cachedResolveArtistNames = vi.fn();
vi.mock("@/components/sections/home/home-fetchers", () => ({
  fetchHomeLots: (...a: unknown[]) => fetchHomeLots(...a),
}));
vi.mock("@/lib/data/http/category-interests.server", () => ({
  getServerCategoryInterests: () => getServerCategoryInterests(),
}));
vi.mock("@/lib/data/http/public-catalogue.server", () => ({
  getPublicCategories: () => getPublicCategories(),
}));
vi.mock("@/lib/departments/lot-media-treatments.server", () => ({
  getLotMediaTreatments: () => getLotMediaTreatments(),
}));
vi.mock("@/lib/data/artist-names.server", () => ({
  cachedResolveArtistNames: (...a: unknown[]) => cachedResolveArtistNames(...a),
}));

vi.mock("@/lib/home-sections/lot-card", () => ({
  homeLotCard: (
    lot: { id: string; artistId: string | null },
    _sale: null,
    names: Record<string, string>,
  ) => ({
    id: lot.id,
    artistName: (lot.artistId ? names[lot.artistId] : undefined) ?? null,
  }),
}));

import { loadForYouRow } from "./for-you.server";

const lot = (id: string, artistId: string | null = null) => ({
  id,
  title: `Lot ${id}`,
  artistId,
  images: [],
  status: "active",
});
const lots = (n: number, prefix: string) =>
  Array.from({ length: n }, (_, i) => lot(`${prefix}${i}`));
const interests = (categoryIds: string[]) => ({
  categoryIds,
  onboardingCompleted: true,
  onboardingCompletedAt: null,
});

beforeEach(() => {
  for (const m of [
    fetchHomeLots,
    getServerCategoryInterests,
    getPublicCategories,
    getLotMediaTreatments,
    cachedResolveArtistNames,
  ])
    m.mockReset();
  getPublicCategories.mockResolvedValue([
    { id: "c1", name: "Paintings" },
    { id: "c2", name: "Prints" },
    { id: "c3", name: "Watches" },
  ]);
  getLotMediaTreatments.mockResolvedValue({});
  cachedResolveArtistNames.mockResolvedValue({});
});

describe("loadForYouRow", () => {
  it("is null, and reads no lots, when the buyer has no interests", async () => {
    getServerCategoryInterests.mockResolvedValue(interests([]));
    expect(await loadForYouRow()).toBeNull();
    expect(fetchHomeLots).not.toHaveBeenCalled();
  });

  it("reads upcoming and live lots only, 4 at a time, from the public list", async () => {
    getServerCategoryInterests.mockResolvedValue(interests(["c1"]));
    fetchHomeLots.mockResolvedValue(lots(4, "a"));
    await loadForYouRow();
    expect(fetchHomeLots).toHaveBeenCalledWith({
      categoryId: "c1",
      statuses: ["active", "scheduled"],
      sort: "endingAsc",
      limit: 4,
    });
  });

  it("walks the interests in the buyer's order and stops at the first with 4 lots", async () => {
    getServerCategoryInterests.mockResolvedValue(interests(["c3", "c1", "c2"]));
    fetchHomeLots.mockImplementation(async ({ categoryId }: { categoryId: string }) =>
      categoryId === "c3" ? lots(2, "w") : lots(4, categoryId),
    );
    const row = await loadForYouRow();
    expect(fetchHomeLots.mock.calls.map(([q]) => q.categoryId)).toEqual(["c3", "c1"]);
    expect(row?.department).toBe("Paintings");
    expect(row?.lots.map((l) => l.id)).toEqual(["c10", "c11", "c12", "c13"]);
  });

  it("skips interests whose category is not in the public list", async () => {
    getServerCategoryInterests.mockResolvedValue(interests(["hidden", "c2"]));
    fetchHomeLots.mockResolvedValue(lots(4, "p"));
    const row = await loadForYouRow();
    expect(fetchHomeLots).toHaveBeenCalledTimes(1);
    expect(fetchHomeLots.mock.calls[0]?.[0].categoryId).toBe("c2");
    expect(row?.department).toBe("Prints");
  });

  it("is null when no interest has 4 lots", async () => {
    getServerCategoryInterests.mockResolvedValue(interests(["c1", "c2"]));
    fetchHomeLots.mockResolvedValue(lots(3, "x"));
    expect(await loadForYouRow()).toBeNull();
  });

  it("names each card's artist from the lots of the interest that matched", async () => {
    getServerCategoryInterests.mockResolvedValue(interests(["c1", "c2"]));
    fetchHomeLots.mockImplementation(async ({ categoryId }: { categoryId: string }) =>
      categoryId === "c1"
        ? lots(1, "a")
        : Array.from({ length: 4 }, (_, i) => lot(`b${i}`, "art-b")),
    );
    cachedResolveArtistNames.mockImplementation(async (ids: (string | null)[]) =>
      ids.includes("art-b") ? { "art-b": "B. Painter" } : {},
    );
    const row = await loadForYouRow();
    expect(row?.lots.every((l) => l.artistName === "B. Painter")).toBe(true);
  });
});
