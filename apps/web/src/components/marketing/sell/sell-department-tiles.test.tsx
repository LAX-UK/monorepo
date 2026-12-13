import { SellDepartmentTiles } from "@/components/marketing/sell/sell-department-tiles";
import { sellDepartmentTiles } from "@/lib/sell-pages/sell-tiles";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("SellDepartmentTiles", () => {
  const tiles = sellDepartmentTiles({});

  it("makes each whole tile one link, named by the department and its sub-line", () => {
    render(<SellDepartmentTiles tiles={tiles} />);
    const watches = screen.getByTestId("sell-department-watches-clocks");
    expect(watches.tagName).toBe("A");
    expect(watches.getAttribute("href")).toBe("/sell/watches");
    expect(watches.textContent).toContain("Watches & clocks");
    expect(watches.textContent).toContain("Wristwatches");
    const paintings = screen.getByTestId("sell-department-paintings");
    expect(paintings.getAttribute("href")).toContain("categorySlug=paintings");
  });

  it("does not repeat the link inside a tile", () => {
    render(<SellDepartmentTiles tiles={tiles} />);
    const tile = screen.getByTestId("sell-department-sculpture");
    expect(within(tile).queryAllByRole("link")).toHaveLength(0);
  });

  it("has no tile for estates or corporate, which are a line with two links", () => {
    render(<SellDepartmentTiles tiles={tiles} />);
    expect(screen.queryByTestId("sell-department-estate")).toBeNull();
    expect(screen.queryByTestId("sell-department-corporate")).toBeNull();
    const aside = screen.getByTestId("sell-collection-aside");
    expect(aside.textContent).toContain("Selling a collection or for a company?");
    expect(
      within(aside).getByRole("link", { name: "estates and collections" }).getAttribute("href"),
    ).toBe("/sell/estate");
    expect(
      within(aside).getByRole("link", { name: "corporate disposals" }).getAttribute("href"),
    ).toBe("/sell/corporate");
  });

  it("names the section What we sell", () => {
    render(<SellDepartmentTiles tiles={tiles} />);
    expect(screen.getByRole("heading", { name: "What we sell" })).toBeTruthy();
  });
});
