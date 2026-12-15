import { sellDepartmentTiles } from "@/lib/sell-pages/sell-tiles";
import { describe, expect, it } from "vitest";

describe("sellDepartmentTiles", () => {
  const tiles = sellDepartmentTiles({ paintings: "categories/paintings.jpg" });
  const ids = tiles.map((tile) => tile.id);

  it("leaves estates and corporate disposals to the line under the tiles", () => {
    expect(ids).not.toContain("estate");
    expect(ids).not.toContain("corporate");
  });

  it("keeps jewellery and handbags hidden", () => {
    expect(ids).not.toContain("jewellery");
    expect(ids).not.toContain("handbags-accessories");
  });

  it("gives each tile its department's picture, or none", () => {
    expect(tiles.find((t) => t.id === "paintings")?.imageKey).toBe("categories/paintings.jpg");
    expect(tiles.find((t) => t.id === "sculpture")?.imageKey).toBeNull();
  });

  it("leads to the department page where there is one, else to the form with it chosen", () => {
    expect(tiles.find((t) => t.id === "motor-cars")?.href).toBe("/sell/motor-cars");
    expect(tiles.find((t) => t.id === "sculpture")?.href).toContain("categorySlug=sculpture");
  });
});
