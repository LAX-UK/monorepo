import type { CategoryNode } from "@auction/types";
import { describe, expect, it } from "vitest";
import { departmentNamesById, departmentOptions, parseDepartmentIds } from "./department-names";

const node = (id: string, name: string, children: CategoryNode[] = []) =>
  ({ id, name, children }) as CategoryNode;

describe("departmentNamesById", () => {
  it("names every category after its top-level department", () => {
    const names = departmentNamesById([
      node("watches", "Watches", [node("rolex", "Rolex", [node("daytona", "Daytona")])]),
      node("art", "Fine art"),
    ]);
    expect(names.get("watches")).toBe("Watches");
    expect(names.get("rolex")).toBe("Watches");
    expect(names.get("daytona")).toBe("Watches");
    expect(names.get("art")).toBe("Fine art");
    expect(names.get("unknown")).toBeUndefined();
  });
});

describe("departmentOptions", () => {
  it("offers the top-level categories that are not archived, in tree order", () => {
    const archived = { ...node("old", "Old"), archived: true } as CategoryNode;
    expect(
      departmentOptions([
        node("watches", "Watches", [node("rolex", "Rolex")]),
        archived,
        node("art", "Fine art"),
      ]),
    ).toEqual([
      { value: "watches", label: "Watches" },
      { value: "art", label: "Fine art" },
    ]);
  });
});

describe("parseDepartmentIds", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";

  it("reads a comma list of ids once each, lowercased", () => {
    expect(parseDepartmentIds(`${A.toUpperCase()}, ${B},${A}`)).toEqual([A, B]);
    expect(parseDepartmentIds([A, B])).toEqual([A, B]);
  });

  it("drops what is not an id, and reads nothing as no filter", () => {
    expect(parseDepartmentIds("watches,1 or 1=1")).toBeUndefined();
    expect(parseDepartmentIds("")).toBeUndefined();
    expect(parseDepartmentIds(undefined)).toBeUndefined();
  });
});
