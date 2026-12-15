import { hangLot } from "@/lib/hang/hang-fixtures";
import { buildDepartments, departmentKeyOf } from "@/lib/home-sections/departments";
import { notableOrder } from "@/lib/home-sections/lot-order";
import { DEPARTMENTS } from "@auction/domain";
import type { Category } from "@auction/types";
import { describe, expect, it } from "vitest";

const category = (slug: string, over: Partial<Category> = {}): Category => ({
  id: `id-${slug}`,
  name: slug.toUpperCase(),
  slug,
  description: null,
  archived: false,
  sortOrder: 0,
  parentId: null,
  heroImageKey: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const lotIn = (slug: string, over: Parameters<typeof hangLot>[0] = {}) =>
  hangLot({
    id: `lot-${slug}-${over.id ?? "a"}`,
    categoryId: `id-${slug}`,
    categoryIds: [`id-${slug}`],
    images: [`/${slug}.jpg`],
    ...over,
  });

const withPictures = DEPARTMENTS.map((d) =>
  category(d.slug, { heroImageKey: `staff/${d.slug}.jpg` }),
);

describe("buildDepartments", () => {
  it("shows all fourteen departments from the one list, in its order", () => {
    const shown = buildDepartments(withPictures, []);
    expect(shown?.map((d) => d.name)).toEqual(DEPARTMENTS.map((d) => d.label));
  });

  it("uses the department list's name, not the category's", () => {
    const shown = buildDepartments(withPictures, []);
    expect(shown?.[6]?.name).toBe("Watches & clocks");
  });

  it("leaves out a department with no picture at all", () => {
    const categories = withPictures.map((c) =>
      c.slug === "motor-cars" ? { ...c, heroImageKey: null } : c,
    );
    const names = buildDepartments(categories, [])?.map((d) => d.name);
    expect(names).not.toContain("Motor cars");
    expect(names).toHaveLength(13);
  });

  it("leaves out a department with no category, and categories outside the fourteen", () => {
    const categories = [
      ...withPictures.filter((c) => c.slug !== "sculpture"),
      category("antiques", { heroImageKey: "staff/antiques.jpg" }),
    ];
    const names = buildDepartments(categories, [])?.map((d) => d.name);
    expect(names).not.toContain("Sculpture");
    expect(names).toHaveLength(13);
  });

  it("uses the staff picture before any lot's", () => {
    const shown = buildDepartments(withPictures, [lotIn("paintings")]);
    expect(shown?.[0]).toMatchObject({ imageUrl: "staff/paintings.jpg", imageSource: "staff" });
  });

  it("falls back to the latest sold lot, then to the latest lot", () => {
    const categories = [category("paintings"), category("sculpture"), category("drawings")];
    const soldEarlier = lotIn("paintings", {
      id: "sold-1",
      status: "ended",
      winnerId: "u1",
      images: ["/sold-early.jpg"],
      endTime: new Date("2026-09-01T10:00:00Z"),
    });
    const soldLater = lotIn("paintings", {
      id: "sold-2",
      status: "ended",
      winnerId: "u1",
      images: ["/sold-late.jpg"],
      endTime: new Date("2026-10-01T10:00:00Z"),
    });
    const liveNewest = lotIn("paintings", {
      id: "live",
      images: ["/live.jpg"],
      endTime: new Date("2026-12-01T10:00:00Z"),
    });
    const onlyLive = lotIn("sculpture", { images: ["/sculpture-live.jpg"] });
    const shown = buildDepartments(categories, [
      soldEarlier,
      soldLater,
      liveNewest,
      onlyLive,
      lotIn("drawings"),
    ]);
    const url = (name: string) => shown?.find((d) => d.name === name)?.imageUrl;
    expect(url("Paintings")).toBe("/sold-late.jpg");
    expect(url("Sculpture")).toBe("/sculpture-live.jpg");
    expect(shown?.find((d) => d.name === "Sculpture")?.imageSource).toBe("lot");
  });

  it("puts departments with live or upcoming lots first", () => {
    const sold = lotIn("paintings", { id: "s", status: "ended", winnerId: "u1" });
    const live = lotIn("motor-cars", { status: "active" });
    const upcoming = lotIn("books-manuscripts", { status: "scheduled" });
    const shown = buildDepartments(withPictures, [sold, live, upcoming]);
    expect(shown?.slice(0, 2).map((d) => d.name)).toEqual(["Motor cars", "Books & manuscripts"]);
    expect(shown?.[2]?.name).toBe("Paintings");
  });

  it("links each tile to its department page", () => {
    expect(buildDepartments(withPictures, [])?.[0]?.href).toBe("/departments/paintings");
  });

  it("keeps the catalogue search for a department hidden by default", () => {
    const shown = buildDepartments(withPictures, []);
    expect(shown?.find((d) => d.name === "Jewellery")?.href).toBe(
      "/search?categoryId=id-jewellery",
    );
  });

  it("is hidden below three departments", () => {
    expect(buildDepartments(withPictures.slice(0, 2), [])).toBeNull();
  });
});

describe("departmentKeyOf", () => {
  const categories = [
    ...withPictures,
    category("oil-on-canvas"),
    category("works-on-paper"),
    category("antiques"),
  ];
  const lotOf = (id: string, ids: readonly string[], price = "500") =>
    hangLot({
      id,
      categoryId: ids[0] ?? "",
      categoryIds: [...ids],
      status: "ended",
      hasWinner: true,
      currentPrice: price,
      images: [`/${id}.jpg`],
    });
  const key = departmentKeyOf(categories);

  it("files a lot under the first of its categories that is a department", () => {
    expect(key(lotOf("a", ["id-oil-on-canvas", "id-paintings"]))).toBe("paintings");
    expect(key(lotOf("b", ["id-works-on-paper", "id-paintings", "id-drawings"]))).toBe("paintings");
    expect(key(lotOf("c", ["id-drawings", "id-paintings"]))).toBe("drawings");
  });

  it("falls back to the primary category for a lot in no department, and for a lot with no list", () => {
    expect(key(lotOf("d", ["id-antiques"]))).toBe("id-antiques");
    expect(key(hangLot({ id: "e", categoryId: "id-sculpture", categoryIds: [] }))).toBe(
      "sculpture",
    );
  });

  it("does not count an archived department's category", () => {
    const archived = categories.map((c) => (c.slug === "paintings" ? { ...c, archived: true } : c));
    expect(departmentKeyOf(archived)(lotOf("f", ["id-paintings"]))).toBe("id-paintings");
  });

  it("caps notable results by department, not by primary category", () => {
    // Three paintings whose primary categories differ: they are one department, so two show first.
    const lots = [
      lotOf("p1", ["id-oil-on-canvas", "id-paintings"], "900"),
      lotOf("p2", ["id-paintings"], "800"),
      lotOf("p3", ["id-works-on-paper", "id-paintings"], "700"),
      lotOf("w1", ["id-watches-clocks"], "100"),
      lotOf("x1", ["id-antiques"], "50"),
    ];
    expect(notableOrder(lots, 2, key).map((lot) => lot.id)).toEqual(["p1", "p2", "w1", "x1", "p3"]);
  });
});
