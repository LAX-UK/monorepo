import type { HomeDepartment } from "@/lib/home-sections/types";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HomeDepartmentsSection, departmentGridColumns } from "./home-departments";

afterEach(cleanup);

const departments = (count: number): HomeDepartment[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `d-${index}`,
    name: `Department ${index}`,
    href: `/search?categoryId=d-${index}`,
    imageUrl: `/d-${index}.jpg`,
    imageSource: "staff",
  }));

describe("departmentGridColumns", () => {
  it.each([
    [3, "lg:grid-cols-6"],
    [12, "lg:grid-cols-6"],
    [13, "lg:grid-cols-7"],
    [14, "lg:grid-cols-7"],
  ])("%i tiles use %s", (count, columns) => {
    expect(departmentGridColumns(count)).toBe(columns);
  });
});

describe("HomeDepartmentsSection", () => {
  it.each([
    [12, "lg:grid-cols-6", "lg:grid-cols-7"],
    [14, "lg:grid-cols-7", "lg:grid-cols-6"],
  ])("lays %i tiles out in %s, with no ragged last row", (count, wanted, unwanted) => {
    const { container } = render(<HomeDepartmentsSection departments={departments(count)} />);
    const list = container.querySelector("ul");
    expect(list?.children).toHaveLength(count);
    expect(list?.className).toContain(wanted);
    expect(list?.className).not.toContain(unwanted);
  });
});

describe("HomeDepartmentsSection card link", () => {
  it("gives each tile one link, the name, that fills the tile", () => {
    const { container } = render(<HomeDepartmentsSection departments={departments(2)} />);
    const tile = container.querySelector("article");
    expect(tile?.querySelectorAll("a")).toHaveLength(1);
    expect(tile).toHaveClass("relative");
    const link = tile?.querySelector("a");
    expect(link?.hasAttribute("data-card-link")).toBe(true);
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    expect(link?.getAttribute("href")).toBe("/search?categoryId=d-0");
  });
});
