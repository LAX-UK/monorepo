import { describe, expect, it } from "vitest";
import {
  browsableDepartment,
  browsableDepartments,
  departmentNoun,
  departmentPagePath,
  departmentSellHref,
} from "./department-pages";

describe("department pages", () => {
  it("addresses a page by slug", () => {
    expect(departmentPagePath("motor-cars")).toBe("/departments/motor-cars");
  });

  it("leaves out the departments hidden by default", () => {
    const slugs = browsableDepartments().map((department) => department.slug);
    expect(slugs).toContain("paintings");
    expect(slugs).not.toContain("jewellery");
    expect(slugs).not.toContain("handbags-accessories");
    expect(slugs).toHaveLength(12);
  });

  it("finds a browsable department and refuses hidden and unknown ones", () => {
    expect(browsableDepartment("watches-clocks")?.label).toBe("Watches & clocks");
    expect(browsableDepartment("jewellery")).toBeUndefined();
    expect(browsableDepartment("nope")).toBeUndefined();
  });

  it("sends a department with a selling page there, and the rest to the form", () => {
    expect(departmentSellHref("watches-clocks")).toBe("/sell/watches");
    expect(departmentSellHref("paintings")).toContain("paintings");
    expect(departmentSellHref("paintings")).not.toBe("/sell/paintings");
  });

  it("names a department for running text", () => {
    expect(departmentNoun("Watches & clocks")).toBe("watches and clocks");
    expect(departmentNoun("Paintings")).toBe("paintings");
  });
});
