import type { Category } from "@auction/types";
import { describe, expect, it } from "vitest";
import { departmentBrowseRedirect } from "./department-browse-redirect";

const category = (slug: string, over: Partial<Category> = {}): Category =>
  ({ id: `id-${slug}`, slug, name: slug, archived: false, ...over }) as Category;

const categories = [
  category("paintings"),
  category("jewellery"),
  category("old", { archived: true }),
];

describe("departmentBrowseRedirect", () => {
  it("sends a category browse to the department page", () => {
    expect(departmentBrowseRedirect({ categoryId: "id-paintings" }, categories)).toBe(
      "/departments/paintings",
    );
  });

  it("carries the status, sort, ending window and page", () => {
    expect(
      departmentBrowseRedirect(
        {
          categoryId: "id-paintings",
          status: "ended",
          sort: "hammerDesc",
          offset: "24",
          view: "list",
        },
        categories,
      ),
    ).toBe("/departments/paintings?status=past&sort=hammerDesc&offset=24");
    expect(
      departmentBrowseRedirect({ categoryId: "id-paintings", ending: "24h" }, categories),
    ).toBe("/departments/paintings?ending=24h");
  });

  it("drops a status the page has no view for", () => {
    expect(
      departmentBrowseRedirect({ categoryId: "id-paintings", status: "draft" }, categories),
    ).toBe("/departments/paintings");
  });

  it("leaves a real search, an unknown, archived or hidden department alone", () => {
    expect(
      departmentBrowseRedirect({ categoryId: "id-paintings", q: "blue" }, categories),
    ).toBeNull();
    expect(departmentBrowseRedirect({ categoryId: "nope" }, categories)).toBeNull();
    expect(departmentBrowseRedirect({ categoryId: "id-old" }, categories)).toBeNull();
    expect(departmentBrowseRedirect({ categoryId: "id-jewellery" }, categories)).toBeNull();
    expect(departmentBrowseRedirect({}, categories)).toBeNull();
  });
});
